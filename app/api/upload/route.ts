import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import * as xlsx from "xlsx";
import { format, differenceInMinutes, getDay, isValid } from "date-fns";

// Prevent multiple Prisma instances in development
const globalForPrisma = global as unknown as { prisma: PrismaClient };
const prisma = globalForPrisma.prisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }

    // 1. Read the Excel File
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);
    const workbook = xlsx.read(buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    
    // Convert to JSON with raw: false to treat dates/times as text strings
    const jsonData = xlsx.utils.sheet_to_json(sheet, { raw: false });

    // 2. Process each row
    for (const row of jsonData as any[]) {
      const empName = row["Employee Name"];
      const dateStr = row["Date"]; 
      const inTimeStr = row["In-Time"];
      const outTimeStr = row["Out-Time"];

      if (!empName || !dateStr) continue;

      let recordDate = new Date(dateStr);
      
      // 3. Find or Create Employee
      let employee = await prisma.employee.findUnique({
        where: { name: empName },
      });

      if (!employee) {
        employee = await prisma.employee.create({
          data: { name: empName },
        });
      }

      // 4. Calculate Business Logic
      let workedHours = 0;
      let isLeave = false;
      const dayOfWeek = getDay(recordDate); // 0 = Sunday, 1 = Monday... 6 = Saturday
      let dayType = "Weekday";

      if (dayOfWeek === 0) dayType = "Sunday";
      else if (dayOfWeek === 6) dayType = "Saturday";

      // 4a. Check for Leave (Missing Times)
      if (!inTimeStr || !outTimeStr) {
        if (dayType !== "Sunday") {
          isLeave = true;
        }
      } else {
        // 4b. Parse Dates
        const dateString = format(recordDate, "yyyy-MM-dd");
        
        // Construct Actual Timings
        const actualIn = new Date(`${dateString}T${inTimeStr}:00`);
        const actualOut = new Date(`${dateString}T${outTimeStr}:00`);

        // Construct POLICY Timings (The Boundaries)
        const policyStart = new Date(`${dateString}T10:00:00`);
        let policyEnd = new Date(`${dateString}T18:30:00`); // Default Weekday End

        if (dayType === "Saturday") {
          policyEnd = new Date(`${dateString}T14:00:00`); // Saturday End
        }

        if (isValid(actualIn) && isValid(actualOut)) {
          // --- THE CLAMPING LOGIC ---
          
          // Effective In: Later of (10:00 AM) OR (Actual In)
          const effectiveIn = actualIn < policyStart ? policyStart : actualIn;

          // Effective Out: Earlier of (Policy End) OR (Actual Out)
          const effectiveOut = actualOut > policyEnd ? policyEnd : actualOut;

          // Calculate difference only if valid (Effective Out must be after Effective In)
          if (effectiveOut > effectiveIn) {
            const minutes = differenceInMinutes(effectiveOut, effectiveIn);
            workedHours = Number((minutes / 60).toFixed(2)); // Convert to hours
          } else {
            // If they arrived after the shift ended, or left before it started
             workedHours = 0;
          }

        } else {
           if (dayType !== "Sunday") isLeave = true;
        }
      }

      // 5. Save Record to DB
      await prisma.attendanceRecord.upsert({
        where: {
          employeeId_date: {
            employeeId: employee.id,
            date: recordDate,
          },
        },
        update: {
          inTime: inTimeStr ? String(inTimeStr) : null,
          outTime: outTimeStr ? String(outTimeStr) : null,
          workedHours,
          isLeave,
          dayType,
        },
        create: {
          employeeId: employee.id,
          date: recordDate,
          inTime: inTimeStr ? String(inTimeStr) : null,
          outTime: outTimeStr ? String(outTimeStr) : null,
          workedHours,
          isLeave,
          dayType,
        },
      });
    }

    return NextResponse.json({ message: "Data processed successfully" });
  } catch (error) {
    console.error("Upload Error:", error);
    return NextResponse.json({ error: "Failed to process file" }, { status: 500 });
  }
}