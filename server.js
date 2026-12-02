const express = require("express");
const axios = require("axios");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const SCOPES = "patient/Patient.read";


// 🔑 CONFIG (replace if needed)
CLIENT_ID = "j3kCzmXH0u0mzsdaAnuBuF5AjrviDjjsW2W2fcG5D8s"
CLIENT_SECRET = "ZiHu5h5je2btobVqPTDPTZ85dGkOTySId8kqswtSydMJZu-ISKYXXlhe0dAl8LIv"

AUTH_URL = "https://staging-oauthserver.ecwcloud.com/oauth/oauth2/authorize"
TOKEN_URL = "https://staging-oauthserver.ecwcloud.com/oauth/oauth2/token"

REDIRECT_URI = "https://remr-launch-pi.vercel.app/callback"

// 🧠 Temporary in-memory store (for demo only)
let sessionStore = {};

// 🔐 PKCE Generator
function generatePKCE() {
  const code_verifier = crypto.randomBytes(32).toString("base64url");

  const code_challenge = crypto
    .createHash("sha256")
    .update(code_verifier)
    .digest("base64url");

  return { code_verifier, code_challenge };
}

// 🚀 Step 1: Launch endpoint (EHR hits this)
app.get("/", (req, res) => {
  const { iss, launch } = req.query;

  if (!iss || !launch) {
    return res.send("❌ Missing iss or launch parameter");
  }

  console.log("ISS:", iss);
  console.log("Launch:", launch);

  // Generate secure state + PKCE
  const state = crypto.randomBytes(16).toString("hex");
  const { code_verifier, code_challenge } = generatePKCE();

  // Store session data
  sessionStore[state] = {
    code_verifier,
    iss,
  };

  // Build Authorization URL
  const authUrl =
    `${AUTH_URL}?response_type=code` +
    `&client_id=${CLIENT_ID}` +
    `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
    `&scope=${encodeURIComponent(SCOPES)}` +
    `&state=${state}` +
    `&aud=${iss}` +
    `&launch=${launch}` +
    `&code_challenge=${code_challenge}` +
    `&code_challenge_method=S256`;

  console.log("Redirecting to:", authUrl);

  res.redirect(authUrl);
});

// 🔄 Step 2: Callback (receive code → exchange token)
app.get("/callback", async (req, res) => {
  const { code, state, error } = req.query;

  console.log("Callback Query:", req.query);

  if (error) {
    return res.status(400).json({
      error: "Error from ECW",
      details: error
    });
  }

  if (!code || !state) {
    return res.status(400).json({
      error: "Missing code or state"
    });
  }

  const session = sessionStore[state];

  if (!session) {
    return res.status(400).json({
      error: "Invalid or expired state"
    });
  }

  try {

    const basicAuth = Buffer.from(
      `${CLIENT_ID}:${CLIENT_SECRET}`
    ).toString("base64");

    const tokenResponse = await axios.post(
      TOKEN_URL,
      new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        code_verifier: session.code_verifier,
      }),
      {
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Basic ${basicAuth}`,
        },
      }
    );

    const { access_token, patient } = tokenResponse.data;

    console.log("Patient Context:", patient);

    if (!access_token) {
      return res.status(400).json({
        error: "Access token not received"
      });
    }

    if (!patient) {
      return res.status(400).json({
        error: "Patient context not received"
      });
    }

    // FHIR Patient API Call
    const patientResponse = await axios.get(
      `${session.iss}/Patient/${patient}`,
      {
        headers: {
          Authorization: `Bearer ${access_token}`,
          Accept: "application/fhir+json"
        }
      }
    );

    // Return only patient data
    return res.json({
      launchSuccessful: true,
      patientId: patient,
      patient: patientResponse.data
    });

  } catch (err) {

    console.error(
      "Error:",
      err.response?.data || err.message
    );

    return res.status(500).json({
      error: "Token exchange or FHIR call failed",
      details: err.response?.data || err.message
    });
  }
});

// 🚀 Start server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
