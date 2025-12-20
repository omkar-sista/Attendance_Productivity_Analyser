# Leave & Productivity Analyzer

A full-stack web application that automatically analyzes employee attendance, leave balances, and productivity from a simple Excel sheet.

This project was built as a technical assignment for NMIMS, using a modern stack including Next.js, Prisma, and MongoDB, and is deployed on Vercel.

[![Live Demo](https://img.shields.io/badge/View-Live_Demo-blue?style=for-the-badge&logo=vercel)](https://attendance-productivity-analyser-gqmprzu5s.vercel.app)
[![Repository](https://img.shields.io/badge/View-Code-black?style=for-the-badge&logo=github)](https://github.com/omkar-sista/Attendance_Productivity_Analyser)

---

## Live Demo

![Live Demo Screenshot](./screenshot/Screenshot%20from%202025-12-20%2013-51-14.png)

---

## Table of Contents

-   [What Does This Project Do?](#what-does-this-project-do)
-   [Core Features](#core-features)
-   [How It Works: The Dashboard Explained](#how-it-works-the-dashboard-explained)
-   [Built For The Real World: Robust & Scalable](#built-for-the-real-world-robust--scalable)
-   [Technology Stack](#technology-stack)
-   [How to Run This Project Locally](#how-to-run-this-project-locally)
-   [How to Test This Project](#how-to-test-this-project)

## What Does This Project Do?

Manually calculating employee hours, tracking leaves, and measuring productivity is slow and error-prone. This application solves that problem.

A manager can take their standard attendance Excel file, upload it, and instantly see a beautiful, interactive dashboard with all the key performance metrics for their team. It automates the entire analysis process based on a set of predefined business rules.

## Core Features

-   **Seamless Excel Upload:** Upload `.xlsx` files with a simple drag-and-drop or file picker.
-   **Automated Calculations:** Instantly processes the file to calculate worked hours, mark leaves, and score productivity.
-   **Interactive Dashboard:** A clean and responsive UI to visualize team performance for any selected month.
-   **Detailed Daily Breakdown:** Click on any employee to expand a day-by-day log of their attendance.
-   **Intelligent Error Handling:** Won't crash on bad data. It identifies issues in the Excel file and tells you exactly what's wrong.

## How It Works: The Dashboard Explained

The dashboard's numbers are calculated based on specific business rules. Here’s a simple breakdown of the logic.

#### Working Hours
The system knows the difference between a weekday and a weekend.
-   **Monday to Friday:** Expected hours are **8.5** per day (10:00 AM to 6:30 PM).
-   **Saturday:** Expected hours are **4** (10:00 AM to 2:00 PM).
-   **Sunday:** Is always an off day.

#### Capping ("Effective Hours")
To ensure fairness, the system only counts hours worked within the official timings. If an employee comes in early or stays late, that extra time is not counted towards their productivity score.

#### Leaves
-   An employee is marked "On Leave" if their `In-Time` or `Out-Time` is missing on a working day.
-   Each employee has a monthly allowance of **2 leaves**.

#### **Visual Cue for Exceeded Leaves**
The "Leaves Used" badge is designed to provide immediate visual feedback.
-   **Green (`2 / 2`):** The employee has used their allowed leaves but has not exceeded the limit.
-   **Red (`3 / 2`):** The badge turns red to instantly alert the manager that the employee has taken more leaves than the monthly allowance. This serves as a clear visual indicator of a policy violation, while the productivity score is automatically adjusted to reflect this.

#### Productivity Score
This is the smartest part of the system. Productivity is not just `(Worked Hours / Total Hours)`. It intelligently accounts for the allowed leaves.

-   **Example:** Let's say January has 200 expected work hours.
    -   An employee who works all 200 hours has **100%** productivity.
    -   If they take **1 allowed leave** (worth 8.5 hours), their personal target drops to `191.5` hours. If they work all of those hours, their productivity is still **100%**, because the leave was excused.
    -   If they take **3 leaves**, only the first two are excused. Their target is still `183` hours (`200 - 17`). The third leave is unexcused, so their productivity score will be lower, correctly reflecting that they exceeded their allowance.

## Built For The Real World: Robust & Scalable

This project was engineered to be more than just a prototype. It's designed to handle real-world challenges.

1.  **Resilient to Bad Data:** Using a validation library (**Zod**), the backend checks every single row of the Excel file. If it finds a typo, an invalid date, or a missing name, it logs the error and safely skips that row instead of crashing. It even tells you exactly which rows have problems.

2.  **Handles Large Files Without Crashing:** Uploading a file with thousands of rows can time out a standard server. This application solves this with a high-performance **batch processing** system. It breaks the large file into small, manageable chunks and processes them one after another. This allows the application to handle huge datasets quickly and reliably, even on a serverless platform like Vercel with strict time limits.

3.  **Secure & Scalable Architecture:** The frontend (what you see) is completely separate from the backend (the brain). The frontend can't talk to the database directly. It can only make requests through a secure API, ensuring the data and business logic are protected. This is the standard for modern, scalable web applications.

## Technology Stack

| Category      | Technology                                    |
| :------------ | :-------------------------------------------- |
| **Frontend**  | Next.js 16.x (App Router), React, TypeScript  |
| **Styling**   | Tailwind CSS                                  |
| **Backend**   | Next.js API Routes (Serverless Functions)     |
| **Database**  | MongoDB Atlas                                 |
| **ORM**       | Prisma ORM                                    |
| **Validation**| Zod                                           |
| **Deployment**| Vercel                                        |

## How to Run This Project Locally

1.  **Clone the repository:**
    ```bash
    git clone https://github.com/omkar-sista/Attendance_Productivity_Analyser.git
    cd Attendance_Productivity_Analyser
    ```

2.  **Install dependencies:**
    ```bash
    npm install
    ```

3.  **Set up your database:**
    -   Create a file named `.env` in the project root.
    -   Copy the contents of `.env.example` into it.
    -   Add your MongoDB Atlas connection string to the `DATABASE_URL` variable.

4.  **Sync the database schema with your code:**
    ```bash
    npx prisma db push
    ```

5.  **Run the development server:**
    ```bash
    npm run dev
    ```
    Open [http://localhost:3000](http://localhost:3000) in your browser to see the application.

## How to Test This Project

The `/samples` folder contains Excel files ready for testing.

1.  **`sample-attendance-good.xlsx`**: A clean file with valid data. Use this to see the dashboard and all features working perfectly.
2.  **`sample-attendance-bad.xlsx`**: A file with intentional errors (like text in a date column). Use this to see how the application gracefully catches the errors and reports them to you without crashing.````

### **Final Step: Commit the Changes**

Now, push the new `docs` folder, the screenshot, and the updated `README.md` to your GitHub repository.

```bash
git add .
git commit -m "docs: Add final README with local screenshot and detailed explanations"
git push origin main
```

Your repository is now 100% complete and professional. Congratulations