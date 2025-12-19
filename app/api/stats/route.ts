import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { endOfMonth, eachDayOfInterval, getDay } from "date-fns";

const globalForPrisma = global as unknown as { prisma: PrismaClient };
const prisma = globalForPrisma.prisma || new PrismaClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const monthParam = searchParams.get("month"); 

  if (!monthParam) {
    return NextResponse.json({ error: "Month is required" }, { status: 400 });
  }

  const [year, month] = monthParam.split("-").map(Number);
  const startDate = new Date(year, month - 1, 1);
  const endDate = endOfMonth(startDate);

  // 1. Calculate GLOBAL EXPECTED Hours
  let globalExpectedHours = 0;
  const allDaysInMonth = eachDayOfInterval({ start: startDate, end: endDate });

  allDaysInMonth.forEach((day) => {
    const dayOfWeek = getDay(day);
    if (dayOfWeek === 0) globalExpectedHours += 0;       
    else if (dayOfWeek === 6) globalExpectedHours += 4;  
    else globalExpectedHours += 8.5;                     
  });

  // 2. Fetch ALL Employees (Remove the 'where' filter that hid empty employees)
  const employees = await prisma.employee.findMany({
    include: {
      records: {
        where: { date: { gte: startDate, lte: endDate } },
        orderBy: { date: 'asc' }
      },
    },
  });

  // 3. Process Summary
  const summary = employees.map((emp) => {
    const totalWorked = emp.records.reduce((sum, r) => sum + r.workedHours, 0);
    
    // Identify Leave Days
    const leaveRecords = emp.records.filter((r) => r.isLeave);
    const leavesTaken = leaveRecords.length;

    // "Allowed Leaves" Adjustment
    const leaveCosts = leaveRecords.map(r => {
      if (r.dayType === 'Saturday') return 4.0;
      if (r.dayType === 'Sunday') return 0;
      return 8.5; 
    }).sort((a, b) => b - a);

    let deductibleHours = 0;
    const allowedCount = Math.min(leavesTaken, 2); 
    
    for (let i = 0; i < allowedCount; i++) {
      deductibleHours += leaveCosts[i];
    }

    const personalExpected = Math.max(0, globalExpectedHours - deductibleHours);

    let productivity = 0;
    if (personalExpected > 0) {
      productivity = (totalWorked / personalExpected) * 100;
    }

    return {
      id: emp.id,
      name: emp.name,
      totalWorked: Number(totalWorked.toFixed(2)),
      expectedHours: Number(personalExpected.toFixed(2)),
      leavesTaken,
      productivity: Math.round(productivity),
      records: emp.records,
    };
  });

  // --- CRITICAL CHECK: Does ANYONE have data? ---
  // If the total number of records across ALL employees is 0, return empty.
  // This triggers the "No Data" screen on the frontend.
  const hasAnyRecords = summary.some(emp => emp.records.length > 0);

  if (!hasAnyRecords) {
    return NextResponse.json({ summary: [], expectedHours: globalExpectedHours });
  }

  return NextResponse.json({ summary, expectedHours: globalExpectedHours });
}