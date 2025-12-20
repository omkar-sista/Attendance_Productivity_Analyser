import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import * as xlsx from "xlsx";
import { format, differenceInMinutes, getDay } from "date-fns";
import { z } from "zod";

// Instantiate Prisma Client with a generous transaction timeout.
// Each BATCH must complete within this 60-second window.
const prisma = new PrismaClient({
  transactionOptions: {
    maxWait: 15000, // 15 seconds
    timeout: 60000, // 60 seconds
  },
});

// Zod schema to validate the structure and types of each row from the Excel file.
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

    // Parse the uploaded Excel file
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
    // First, loop through all rows to validate them and separate good from bad.
    for (let i = 0; i < jsonData.length; i++) {
      const row = jsonData[i] as any;
      const rowIndex = i + 2; // For user-friendly error messages (1-based + header)
      const validationResult = attendanceRowSchema.safeParse(row);

      if (!validationResult.success) {
        errorCount++;
        // Collect detailed error messages, up to the defined limit.
        if (errors.length < ERROR_LIMIT) {
          validationResult.error.issues.forEach(issue => {
            errors.push(`Row ${rowIndex}: ${issue.message} (Field: ${issue.path.join(', ')})`);
          });
        }
      } else {
        validRows.push(validationResult.data);
      }
    }

    // If the error limit was exceeded, add a summary message.
    if (errorCount > ERROR_LIMIT) {
      errors.push(`... and ${errorCount - ERROR_LIMIT} more errors.`);
    }

    // --- BATCH PROCESSING ---
    // If there are any valid rows, process them in chunks.
    if (validRows.length > 0) {
      const BATCH_SIZE = 500; // A sensible chunk size to avoid timeouts.
      
      for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
        const batch = validRows.slice(i, i + BATCH_SIZE);
        
        // Each batch runs in its own isolated transaction.
        await prisma.$transaction(async (tx) => {
          
          // --- Pass 1: Handle all employees for this batch ---
          const employeeNames = [...new Set(batch.map(row => row["Employee Name"]))];
          await Promise.all(
            employeeNames.map(name => tx.employee.upsert({
              where: { name },
              update: {},
              create: { name },
            }))
          );

          // Fetch all employees for this batch to create a quick lookup map of name -> id.
          const employees = await tx.employee.findMany({ where: { name: { in: employeeNames } } });
          const employeeNameToIdMap = new Map(employees.map(e => [e.name, e.id]));

          // --- Pass 2: Handle all attendance records for this batch ---
          const recordUpsertPromises = batch.map(row => {
            const empId = employeeNameToIdMap.get(row["Employee Name"]);
            if (!empId) return null; // Safety check

            // Calculate business logic (worked hours, leave status, etc.)
            const { "Date": recordDate, "In-Time": inTimeStr, "Out-Time": outTimeStr } = row;
            let workedHours = 0;
            let isLeave = false;
            const dayOfWeek = getDay(recordDate);
            let dayType = "Weekday";
            if (dayOfWeek === 0) dayType = "Sunday";
            else if (dayOfWeek === 6) dayType = "Saturday";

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

          // Execute all record upserts for this batch in parallel.
          await Promise.all(recordUpsertPromises.filter(p => p !== null));
        });
      }
    }

    // Formulate the final response message for the user.
    const processedCount = validRows.length;
    const totalCount = jsonData.length;
    let message = `Successfully processed ${processedCount} out of ${totalCount} records.`;
    if (errorCount > 0) {
      message += ` Found ${errorCount} total issues.`
    }

    return NextResponse.json({ message, errors });

  } catch (error: any) {
    console.error("Upload Error:", error);
    // Fallback for critical, unexpected errors (e.g., corrupt file format).
    return NextResponse.json({ 
        message: "A critical server error occurred.", 
        errors: [error.message || "Could not process file. The file may be corrupt or in the wrong format."] 
    }, { status: 500 });
  }
}