# RecoverIQ Hackathon End-to-End Demonstration Guide

Follow this 20-step workflow to demonstrate the complete journey of an overdue loan in RecoverIQ:

1. **Manager Login**: Sign in at `/login` using **Level-2 Manager** (`l2manager@recoveriq.demo` / `RecoverIQ@2026`).
2. **Upload Overdue Loan Data**: Navigate to **Reports & Intake** (`/imports`), download the sample CSV template, and upload it.
3. **Validate & Preview**: Inspect duplicate/error detection and valid rows, then click **Confirm Import & Run AI Risk**.
4. **AI Risk & Routing**: View newly created cases in **Case Management** (`/cases`) with scores (0–100) and recommended channels.
5. **Digital Reminder**: Open **Communication Center** (`/communications`), pick a Low-Risk customer (e.g., Rahul Sharma), choose English/Hindi/Marathi, and dispatch a policy-checked simulated reminder.
6. **Multilingual AI Voice Simulation**: Open **AI Voice Center** (`/voice`), pick a customer, choose Hindi/Marathi/English, click **Simulate Voice Call**, and observe transcription, hardship/intent sentiment, and automatic pending **Promise-to-Pay** creation.
7. **Allocate Field Case**: In **Case Management**, click **Assign** -> **Auto-Assign by PIN & Workload** to allocate a High/Critical case to Vikram Desai (`agent@recoveriq.demo`).
8. **Field Agent Mobile PWA**: Log out and sign in as `agent@recoveriq.demo`. Resize browser to mobile view (or open on mobile).
9. **GPS Check-In & Note**: Click **GPS Check-In** on an assigned case, add a borrower statement via **Note**, and optionally test offline mode (toggle Offline in DevTools -> add note -> toggle Online -> click **Sync Offline Queue**).
10. **Razorpay Test Payment & Verification**: Click **Pay Link** -> **Complete & Verify Test Payment**. The backend verifies the HMAC signature, updates loan outstanding balance atomically, marks PTP fulfilled, and transitions the case to **Case Resolved**.
11. **Executive Intelligence & Audit Trail**: Log in as `exec@recoveriq.demo` (`/executive`) to verify live KPI updates, 8 charts, digital receipt, and immutable entries in **Compliance Center** (`/compliance`).
