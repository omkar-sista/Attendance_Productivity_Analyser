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

    // --- 1. VALIDATION PASS ---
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

    // --- 2. HYPER-OPTIMIZED DATA PROCESSING ---
    if (validRows.length > 0) {
      // --- GLOBAL EMPLOYEE PASS (VERY FAST) ---
      // Get all unique names and ensure they exist in the DB.
      const employeeNames = [...new Set(validRows.map(row => row["Employee Name"]))];
      await Promise.all(
        employeeNames.map(name => prisma.employee.upsert({
          where: { name },
          update: {},
          create: { name },
        }))
      );

      // Fetch all employees ONCE to create a fast lookup map.
      const employees = await prisma.employee.findMany({ 
        where: { name: { in: employeeNames } },
        select: { id: true, name: true }
      });
      const employeeNameToIdMap = new Map(employees.map(e => [e.name, e.id]));

      // --- DATA PREPARATION (IN MEMORY - INSTANT) ---
      const recordsToProcess = validRows.map(row => {
        const empId = employeeNameToIdMap.get(row["Employee Name"]);
        if (!empId) return null;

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

        return {
          employeeId: empId, date: recordDate, inTime: inTimeStr || null,
          outTime: outTimeStr || null, workedHours, isLeave, dayType,
        };
      }).filter((rec): rec is NonNullable<typeof rec> => rec !== null);

      // --- BATCHED BULK UPSERT (DELETE + CREATE) ---
      // This is the fastest way to handle "upserting" many records.
      const BATCH_SIZE = 500; // Use a larger batch size for these fast operations.
      for (let i = 0; i < recordsToProcess.length; i += BATCH_SIZE) {
        const batch = recordsToProcess.slice(i, i + BATCH_SIZE);
        
        // Delete existing records for this batch's employees and dates.
        await prisma.attendanceRecord.deleteMany({
          where: {
            OR: batch.map(rec => ({
              employeeId: rec.employeeId,
              date: rec.date,
            })),
          },
        });

        // Bulk insert the new records for this batch.
        await prisma.attendanceRecord.createMany({
          data: batch,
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