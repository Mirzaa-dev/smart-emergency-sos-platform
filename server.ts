import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import twilio from "twilio";
import dotenv from "dotenv";
import fs from "fs";

// Load standard .env
dotenv.config();

// Fallback to .env.example if TWILIO keys are missing in .env/environment
if (!process.env.TWILIO_ACCOUNT_SID && fs.existsSync(".env.example")) {
  dotenv.config({ path: ".env.example" });
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Helper to sanitize phone numbers into E.164-compatible strings (remove spaces, parentheses, hyphens)
  const sanitizePhoneNumber = (phone: string) => {
    return phone.trim().replace(/[\s\-\(\)]/g, "");
  };

  // API Route: Check Twilio configuration status
  app.get("/api/twilio-status", (req, res) => {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_PHONE_NUMBER;

    res.json({
      configured: !!(sid && token && from),
      hasSid: !!sid,
      hasToken: !!token,
      hasFrom: !!from,
    });
  });

  // API Route: Send SMS via Twilio
  app.post("/api/send-sms", async (req, res) => {
    try {
      const { to, message } = req.body;

      if (!to || !message) {
        return res.status(400).json({ success: false, error: "Missing 'to' phone number or 'message' text." });
      }

      const sid = process.env.TWILIO_ACCOUNT_SID;
      const token = process.env.TWILIO_AUTH_TOKEN;
      const from = process.env.TWILIO_PHONE_NUMBER;

      if (!sid || !token || !from) {
        console.warn("Twilio credentials are not fully configured in environment variables.");
        return res.status(200).json({
          success: false,
          error: "Twilio credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER) are not set.",
          isMocked: true,
          simulatedMessage: `[SIMULATED SMS] To: ${to}\nMessage: ${message}`
        });
      }

      // Sanitize phone numbers to comply with Twilio E.164 requirements
      const cleanFrom = sanitizePhoneNumber(from);
      const cleanTo = sanitizePhoneNumber(to);

      // Initialize client lazily to avoid startup crashes if keys are bad or missing
      const client = twilio(sid, token);
      
      const response = await client.messages.create({
        body: message,
        from: cleanFrom,
        to: cleanTo
      });

      console.log(`Twilio message sent successfully: ${response.sid}`);
      return res.json({ success: true, sid: response.sid });
    } catch (error: any) {
      console.error("Failed to send Twilio SMS:", error);
      return res.status(200).json({
        success: false,
        error: error.message || "An error occurred while sending SMS.",
        isMocked: true
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
