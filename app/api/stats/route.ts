import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma"; // Use the shared Prisma instance
import { endOfMonth, eachDayOfInterval, getDay } from "date-fns";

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

  // 2. Fetch ALL Employees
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
      if (r.dayType === 'Sunday') return 0; // Sundays don't count against leave cost
      return 8.5; 
    }).sort((a, b) => b - a); // Process higher cost leaves first

    let deductibleHours = 0;
    const allowedCount = Math.min(leavesTaken, 2); 
    
    for (let i = 0; i < allowedCount; i++) {
      deductibleHours += leaveCosts[i];
    }

    const personalExpected = Math.max(0, globalExpectedHours - deductibleHours);

    let productivity = 0;
    // Avoid division by zero if all days in a month are leaves
    if (personalExpected > 0) {
      productivity = (totalWorked / personalExpected) * 100;
    } else if (totalWorked === 0) {
      // If target is 0 and they worked 0, consider it 100% productive (e.g., a short month with 2 leave days)
      productivity = 100;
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

  // Check if ANYONE has data for this month
  const hasAnyRecords = summary.some(emp => emp.records.length > 0);

  if (!hasAnyRecords) {
    return NextResponse.json({ summary: [], expectedHours: globalExpectedHours });
  }

  return NextResponse.json({ summary, expectedHours: globalExpectedHours });
}