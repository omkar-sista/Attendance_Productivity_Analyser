import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import * as xlsx from "xlsx";
import { format, differenceInMinutes, getDay } from "date-fns";
import { z } from "zod";

const attendanceRowSchema = z.object({
  "Employee Name": z.string().min(1, { message: "Employee Name cannot be empty." }),
  "Date": z.coerce.date(),
  "In-Time": z.string().regex(/^\d{2}:\d{2}$/, { message: "In-Time must be in HH:mm format." }).optional().or(z.literal('')),
  "Out-Time": z.string().regex(/^\d{2}:\d{2}$/, { message: "Out-Time must be in HH:mm format." }).optional().or(z.literal('')),
});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const workbook = xlsx.read(buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const jsonData = xlsx.utils.sheet_to_json(sheet, { raw: false });

    const errors: string[] = [];
    const validRows: z.infer<typeof attendanceRowSchema>[] = [];
    
    const ERROR_LIMIT = 25;
    let errorCount = 0;

    // --- VALIDATION PASS ---
    for (let i = 0; i < jsonData.length; i++) {
      const row = jsonData[i] as any;
      const rowIndex = i + 2;
      const validationResult = attendanceRowSchema.safeParse(row);

      if (!validationResult.success) {
        errorCount++;
        if (errors.length < ERROR_LIMIT) {
          validationResult.error.issues.forEach(issue => {
            errors.push(`Row ${rowIndex}: ${issue.message} (Field: ${issue.path.join(', ')})`);
          });
        }
      } else {
        validRows.push(validationResult.data);
      }
    }

    if (errorCount > ERROR_LIMIT) {
      errors.push(`... and ${errorCount - ERROR_LIMIT} more errors.`);
    }

    // --- MONGODB-COMPATIBLE BATCH PROCESSING ---
    if (validRows.length > 0) {
      const BATCH_SIZE = 250; 
      
      for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
        const batch = validRows.slice(i, i + BATCH_SIZE);
        
        // Each batch runs in its own isolated transaction to prevent timeouts.
        await prisma.$transaction(async (tx) => {
          
          // --- Pass 1: Handle all employees for this batch using upsert ---
          const employeeUpsertPromises = [...new Set(batch.map(row => row["Employee Name"]))].map(name => 
            tx.employee.upsert({
              where: { name },
              update: {},
              create: { name },
            })
          );
          await Promise.all(employeeUpsertPromises);

          // Fetch the employees we just ensured exist to get their IDs.
          const employeeNames = batch.map(row => row["Employee Name"]);
          const employees = await tx.employee.findMany({ 
            where: { name: { in: employeeNames } },
            select: { id: true, name: true }
          });
          const employeeNameToIdMap = new Map(employees.map(e => [e.name, e.id]));

          // --- Pass 2: Handle all attendance records for this batch using upsert ---
          const recordUpsertPromises = batch.map(row => {
            const empId = employeeNameToIdMap.get(row["Employee Name"]);
            if (!empId) return null;

            // Business logic calculation
            const { "Date": recordDate, "In-Time": inTimeStr, "Out-Time": outTimeStr } = row;
            let workedHours = 0, isLeave = false;
            const dayOfWeek = getDay(recordDate);
            let dayType = dayOfWeek === 0 ? "Sunday" : dayOfWeek === 6 ? "Saturday" : "Weekday";

            if (!inTimeStr || !outTimeStr) {
              if (dayType !== "Sunday") isLeave = true;
            } else {
              const dateString = format(recordDate, "yyyy-MM-dd");
              const actualIn = new Date(`${dateString}T${inTimeStr}:00`);
              const actualOut = new Date(`${dateString}T${outTimeStr}:00`);
              const policyStart = new Date(`${dateString}T10:00:00`);
              let policyEnd = dayType === "Saturday" ? new Date(`${dateString}T14:00:00`) : new Date(`${dateString}T18:30:00`);
              const effectiveIn = actualIn < policyStart ? policyStart : actualIn;
              const effectiveOut = actualOut > policyEnd ? policyEnd : actualOut;
              if (effectiveOut > effectiveIn) {
                workedHours = Number((differenceInMinutes(effectiveOut, effectiveIn) / 60).toFixed(2));
              }
            }

            // Return the upsert promise for this record.
            return tx.attendanceRecord.upsert({
              where: { employeeId_date: { employeeId: empId, date: recordDate } },
              update: { inTime: inTimeStr || null, outTime: outTimeStr || null, workedHours, isLeave, dayType },
              create: { employeeId: empId, date: recordDate, inTime: inTimeStr || null, outTime: outTimeStr || null, workedHours, isLeave, dayType },
            });
          });

          await Promise.all(recordUpsertPromises.filter(p => p !== null));
        });
      }
    }

    const processedCount = validRows.length;
    const totalCount = jsonData.length;
    let message = `Successfully processed ${processedCount} out of ${totalCount} records.`;
    if (errorCount > 0) message += ` Found ${errorCount} total issues.`;

    return NextResponse.json({ message, errors });

  } catch (error: any) {
    console.error("Upload Error:", error);
    return NextResponse.json({ 
        message: "A critical server error occurred.", 
        errors: [error.message || "Could not process file."] 
    }, { status: 500 });
  }
}