"use client";

import React, { useState, useEffect } from "react";
import { format } from "date-fns";

// Types definition
interface AttendanceRecord {
  id: string;
  date: string;
  inTime: string | null;
  outTime: string | null;
  workedHours: number;
  isLeave: boolean;
  dayType: string;
}

interface EmployeeStat {
  id: string;
  name: string;
  totalWorked: number;
  expectedHours: number; // This represents the PERSONAL target
  leavesTaken: number;
  productivity: number;
  records: AttendanceRecord[];
}

export default function Home() {
  // --- STATE MANAGEMENT ---
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  
  // Dashboard State
  const [month, setMonth] = useState("2024-01");
  const [stats, setStats] = useState<EmployeeStat[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);
  
  // Global Target State (The Baseline for the whole month)
  const [globalTarget, setGlobalTarget] = useState(0); 

  // Accordion State
  const [expandedEmpId, setExpandedEmpId] = useState<string | null>(null);

  // --- EFFECTS ---
  useEffect(() => {
    fetchStats();
  }, [month]);

  // --- API CALLS ---
  const fetchStats = async () => {
    setLoadingStats(true);
    try {
      const res = await fetch(`/api/stats?month=${month}`);
      const data = await res.json();
      
      if (data.summary) {
        setStats(data.summary);
        // Set the Global Baseline (e.g., 211.5)
        setGlobalTarget(data.expectedHours || 0); 
      } else {
        setStats([]);
        setGlobalTarget(0);
      }
    } catch (error) {
      console.error("Failed to fetch stats");
      setStats([]);
      setGlobalTarget(0);
    } finally {
      setLoadingStats(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFile(e.target.files[0]);
      setMessage(""); // Clear error when user selects a file
    }
  };

  const handleUpload = async () => {
    // 1. Validation Check
    if (!file) {
      setMessage("❌ Please select a file first.");
      return;
    }

    setUploading(true);
    setMessage("");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await fetch("/api/upload", { method: "POST", body: formData });
      if (response.ok) {
        setMessage("✅ Upload Successful!");
        fetchStats(); // Refresh data immediately
      } else {
        setMessage("❌ Upload Failed");
      }
    } catch (error) {
      setMessage("❌ Error uploading file");
    } finally {
      setUploading(false);
    }
  };

  // --- HELPERS ---
  const toggleExpand = (id: string) => {
    setExpandedEmpId(expandedEmpId === id ? null : id);
  };

  const getDailyTarget = (dayType: string) => {
    if (dayType === "Saturday") return 4.0;
    if (dayType === "Sunday") return 0.0;
    return 8.5; 
  };

  // Determine if there is ANY data at all for the current month
  const hasAnyData = stats.some((emp) => emp.records.length > 0);

  // --- RENDER ---
  return (
    <main className="min-h-screen bg-gray-50 p-4 md:p-6 font-sans">
      <div className="max-w-6xl mx-auto space-y-6 md:space-y-8">
        
        {/* RESPONSIVE HEADER */}
        <header className="flex flex-col md:flex-row justify-between items-center bg-white p-6 rounded-xl shadow-sm gap-4">
          <h1 className="text-2xl md:text-3xl font-bold text-gray-800 text-center md:text-left">
            Kenmark Productivity Analyzer
          </h1>
          
          <div className="flex items-center gap-4 w-full md:w-auto justify-center">
            <label className="font-medium text-black whitespace-nowrap">Select Month:</label>
            <input 
              type="month" 
              value={month} 
              onChange={(e) => setMonth(e.target.value)}
              className="border p-2 rounded-md text-black w-full md:w-auto"
            />
          </div>
        </header>

        {/* RESPONSIVE UPLOAD SECTION */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100">
          <h2 className="text-xl font-semibold mb-4 text-gray-700">📤 Upload Attendance Sheet</h2>
          <div className="flex flex-col sm:flex-row gap-4 items-center">
            <input 
              type="file" 
              accept=".xlsx" 
              onChange={handleFileChange} 
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            />
            <button 
              onClick={handleUpload} 
              disabled={uploading}
              className="w-full sm:w-auto bg-blue-600 text-white px-6 py-2 rounded-md hover:bg-blue-700 disabled:bg-gray-400 whitespace-nowrap"
            >
              {uploading ? "Processing..." : "Upload & Analyze"}
            </button>
          </div>
          
          {/* Dynamic Message Color */}
          {message && (
            <p className={`mt-3 text-sm font-medium ${message.includes("❌") ? "text-red-600" : "text-green-600"}`}>
              {message}
            </p>
          )}
        </div>

        {/* LOADING STATE */}
        {loadingStats ? (
           <div className="text-center py-20">
             <p className="text-lg text-gray-500">Loading analysis...</p>
           </div>
        ) : hasAnyData ? (
          <>
            {/* 1. DASHBOARD CARDS (Already responsive via Grid) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white p-6 rounded-xl shadow-sm border-l-4 border-blue-500">
                <h3 className="text-gray-500 text-sm">Target Monthly Hours</h3>
                {/* Shows Global Baseline (e.g. 211.5) */}
                <p className="text-3xl font-bold text-gray-800">
                  {globalTarget} hrs
                </p>
              </div>
              <div className="bg-white p-6 rounded-xl shadow-sm border-l-4 border-purple-500">
                <h3 className="text-gray-500 text-sm">Employees Tracked</h3>
                <p className="text-3xl font-bold text-gray-800">{stats.length}</p>
              </div>
              <div className="bg-white p-6 rounded-xl shadow-sm border-l-4 border-green-500">
                <h3 className="text-gray-500 text-sm">Avg Productivity</h3>
                <p className="text-3xl font-bold text-gray-800">
                  {/* Only calculate avg for employees who actually have data to avoid NaN */}
                  {Math.round(
                    stats.filter(e => e.records.length > 0).reduce((acc, curr) => acc + curr.productivity, 0) / 
                    (stats.filter(e => e.records.length > 0).length || 1)
                  )}%
                </p>
              </div>
            </div>

            {/* 2. DATA TABLE (Responsive via overflow-x-auto) */}
            <div className="bg-white rounded-xl shadow-sm overflow-hidden">
              <div className="p-6 border-b">
                <h2 className="text-xl font-semibold text-gray-800">
                  Employee Performance Report
                </h2>
                <p className="text-sm text-gray-500">
                  Click on a row to see daily details.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[800px]">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="p-4 text-sm font-medium text-gray-500">Employee Name</th>
                      <th className="p-4 text-sm font-medium text-gray-500">Worked / Target</th>
                      <th className="p-4 text-sm font-medium text-gray-500">Leaves Used</th>
                      <th className="p-4 text-sm font-medium text-gray-500">Productivity</th>
                      <th className="p-4 text-sm font-medium text-gray-500">Status</th>
                      <th className="p-4 text-sm font-medium text-gray-500">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.map((emp) => {
                      const empHasData = emp.records.length > 0;
                      
                      return (
                        <React.Fragment key={emp.id}>
                          {/* Main Row */}
                          <tr
                            onClick={() => empHasData && toggleExpand(emp.id)}
                            className={`border-t transition-colors ${
                              empHasData ? "cursor-pointer hover:bg-gray-50" : "bg-gray-50 opacity-60"
                            } ${expandedEmpId === emp.id ? "bg-blue-50" : ""}`}
                          >
                            <td className="p-4 font-medium text-gray-900">{emp.name}</td>
                            
                            {/* If Employee Has Data: Show Real Stats */}
                            {empHasData ? (
                              <>
                                <td className="p-4 text-gray-600">
                                  {emp.totalWorked} / <span className="text-gray-400">{emp.expectedHours}</span>
                                </td>
                                <td className="p-4">
                                  <span
                                    className={`px-2 py-1 rounded text-xs font-semibold 
                                  ${
                                    emp.leavesTaken > 2
                                      ? "bg-red-100 text-red-700"
                                      : "bg-green-100 text-green-700"
                                  }`}
                                  >
                                    {emp.leavesTaken} / 2
                                  </span>
                                </td>
                                <td className="p-4">
                                  {/* PROGRESS BAR 3-TIER LOGIC */}
                                  <div className="w-full bg-gray-200 rounded-full h-2.5 max-w-[100px]">
                                    <div
                                      className={`h-2.5 rounded-full ${
                                        emp.productivity >= 85 ? "bg-green-600" : 
                                        emp.productivity >= 61 ? "bg-yellow-500" : 
                                        "bg-red-500"
                                      }`}
                                      style={{
                                        width: `${Math.min(emp.productivity, 100)}%`,
                                      }}
                                    ></div>
                                  </div>
                                  <span className="text-xs text-gray-500 mt-1 block">
                                    {emp.productivity}%
                                  </span>
                                </td>
                                
                                {/* STATUS TEXT 3-TIER LOGIC */}
                                <td className="p-4 text-black">
                                  {emp.productivity >= 85 ? "✅ High" : 
                                   emp.productivity >= 61 ? "⚖️ Medium" : 
                                   "⚠️ Low"}
                                </td>
                                
                                <td className="p-4 text-sm text-blue-600 font-medium">
                                  {expandedEmpId === emp.id ? "Hide Details" : "View Details"}
                                </td>
                              </>
                            ) : (
                              // If Employee Has NO Data: Show Dashes
                              <>
                                <td className="p-4 text-gray-400">- / -</td>
                                <td className="p-4 text-gray-400">-</td>
                                <td className="p-4 text-gray-400">-</td>
                                <td className="p-4 text-gray-400 text-sm">No Data</td>
                                <td className="p-4 text-gray-400 text-sm">-</td>
                              </>
                            )}
                          </tr>

                          {/* Details Row */}
                          {empHasData && expandedEmpId === emp.id && (
                            <tr>
                              <td colSpan={6} className="p-0">
                                <div className="bg-gray-50 p-6 border-b border-gray-200">
                                  <h4 className="font-semibold text-gray-700 mb-3">
                                    📅 Daily Breakdown for {emp.name}
                                  </h4>
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-sm border bg-white rounded-lg overflow-hidden min-w-[600px]">
                                      <thead className="bg-gray-100 text-gray-600">
                                        <tr>
                                          <th className="p-3 text-left">Date</th>
                                          <th className="p-3 text-left">Day Type</th>
                                          <th className="p-3 text-left">Timings</th>
                                          <th className="p-3 text-left">Actual Worked</th>
                                          <th className="p-3 text-left">Expected</th>
                                          <th className="p-3 text-left">Status</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {emp.records.map((rec) => (
                                          <tr key={rec.id} className="border-t hover:bg-gray-50">
                                            <td className="p-3 text-gray-900">
                                              {format(new Date(rec.date), "MMM dd, yyyy")}
                                            </td>
                                            <td className="p-3">
                                              <span
                                                className={`px-2 py-1 rounded text-xs ${
                                                  rec.dayType === "Saturday"
                                                    ? "bg-orange-100 text-orange-700"
                                                    : "bg-gray-100 text-gray-700"
                                                }`}
                                              >
                                                {rec.dayType}
                                              </span>
                                            </td>
                                            <td className="p-3 text-gray-600">
                                              {rec.inTime
                                                ? `${rec.inTime} - ${rec.outTime}`
                                                : "-"}
                                            </td>
                                            <td className="p-3 font-medium text-black">
                                              {rec.workedHours} hrs
                                            </td>
                                            <td className="p-3 text-gray-500">
                                              {getDailyTarget(rec.dayType)} hrs
                                            </td>
                                            <td className="p-3">
                                              {rec.isLeave ? (
                                                <span className="text-red-600 font-semibold bg-red-50 px-2 py-1 rounded">
                                                  On Leave
                                                </span>
                                              ) : (
                                                <span className="text-green-600 font-semibold bg-green-50 px-2 py-1 rounded">
                                                  Present
                                                </span>
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          /* EMPTY STATE - Only shows if NOBODY has data */
          <div className="text-center py-20 bg-white rounded-xl border border-dashed border-gray-300">
            <h3 className="text-xl font-semibold text-gray-800 mb-2">
              No Data Found for This Month
            </h3>
            <p className="text-gray-500">
              Please upload an Excel sheet to analyze attendance for{" "}
              <span className="font-bold text-black">{month}</span>.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}