const express = require("express");
const axios = require("axios");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const SCOPES = "patient/AllergyIntolerance.read patient/Binary.read patient/CarePlan.read patient/CareTeam.read patient/Condition.read patient/Coverage.read patient/Device.read patient/DiagnosticReport.read patient/DocumentReference.read patient/Encounter.read patient/FamilyMemberHistory.read patient/Goal.read patient/Immunization.read patient/Location.read patient/Media.read patient/Medication.read patient/MedicationAdministration.read patient/MedicationDispense.read patient/MedicationRequest.read patient/Observation.read patient/Organization.read patient/Patient.read patient/Practitioner.read patient/PractitionerRole.read patient/Procedure.read patient/Provenance.read patient/QuestionnaireResponse.read patient/RelatedPerson.read patient/ServiceRequest.read patient/Specimen.read user/AllergyIntolerance.read user/Basic.read user/Binary.read user/CarePlan.read user/CareTeam.read user/ChargeItem.read user/Condition.read user/Coverage.read user/Device.read user/DiagnosticReport.read user/DocumentReference.read user/Encounter.read user/FamilyMemberHistory.read user/Goal.read user/Immunization.read user/Location.read user/Media.read user/Medication.read user/MedicationAdministration.read user/MedicationDispense.read user/MedicationRequest.read user/Observation.read user/Organization.read user/Patient.read user/Practitioner.read user/PractitionerRole.read user/Procedure.read user/Provenance.read user/Questionnaire.read user/QuestionnaireResponse.read user/RelatedPerson.read user/ServiceRequest.read user/Specimen.read";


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
    return res.send(`Error from ECW: ${error}`);
  }

  if (!code || !state) {
    return res.send("Missing code or state");
  }

  const session = sessionStore[state];

  if (!session) {
    return res.send("Invalid or expired state");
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

    if (!access_token || !patient) {
      return res.send("Patient context not received.");
    }

    const patientResponse = await axios.get(
      `${session.iss}/Patient/${patient}`,
      {
        headers: {
          Authorization: `Bearer ${access_token}`,
          Accept: "application/fhir+json",
        },
      }
    );

    const p = patientResponse.data;

    const patientName =
      p.name?.[0]?.text ||
      `${p.name?.[0]?.given?.join(" ") || ""} ${
        p.name?.[0]?.family || ""
      }`;

    const gender = p.gender || "Unknown";
    const birthDate = p.birthDate || "Unknown";

    const email =
      p.telecom?.find(t => t.system === "email")?.value ||
      "Not Available";

    const phone =
      p.telecom?.find(t => t.system === "phone")?.value ||
      "Not Available";

    const address = p.address?.[0]
      ? [
          ...(p.address[0].line || []),
          p.address[0].city,
          p.address[0].state,
          p.address[0].postalCode,
          p.address[0].country,
        ]
          .filter(Boolean)
          .join(", ")
      : "Not Available";

    const practitioner =
      p.generalPractitioner?.[0]?.reference ||
      "Not Available";

    res.send(`
<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">

<title>SMART Launch Success</title>

<style>

*{
margin:0;
padding:0;
box-sizing:border-box;
}

body{
font-family:Segoe UI,Arial,sans-serif;
background:#f4f7fc;
color:#1f2937;
}

.header{
background:linear-gradient(135deg,#0d6efd,#0069d9);
padding:30px;
text-align:center;
color:white;
box-shadow:0 2px 8px rgba(0,0,0,.15);
}

.header h1{
font-size:32px;
margin-bottom:8px;
}

.header p{
opacity:.9;
}

.container{
max-width:1100px;
margin:40px auto;
padding:20px;
}

.success{
background:#d1e7dd;
color:#0f5132;
padding:18px;
border-radius:12px;
margin-bottom:25px;
font-weight:600;
}

.patient-card{
background:white;
border-radius:20px;
padding:30px;
box-shadow:0 8px 25px rgba(0,0,0,.08);
}

.patient-name{
font-size:32px;
font-weight:700;
margin-bottom:10px;
color:#0d6efd;
}

.patient-id{
color:#6b7280;
margin-bottom:30px;
}

.grid{
display:grid;
grid-template-columns:repeat(auto-fit,minmax(250px,1fr));
gap:20px;
}

.info-card{
background:#f8fafc;
padding:20px;
border-radius:15px;
border-left:5px solid #0d6efd;
}

.label{
font-size:12px;
font-weight:700;
text-transform:uppercase;
color:#6b7280;
margin-bottom:8px;
}

.value{
font-size:18px;
font-weight:600;
color:#111827;
word-break:break-word;
}

.footer{
text-align:center;
margin-top:40px;
color:#6b7280;
}

.badge{
display:inline-block;
padding:8px 16px;
background:#198754;
color:white;
border-radius:25px;
font-size:14px;
margin-bottom:20px;
}

</style>

</head>

<body>

<div class="header">
<h1>SMART on FHIR Launch</h1>
<p>eClinicalWorks Connection Successful</p>
</div>

<div class="container">

<div class="success">
✅ Launch Completed Successfully and FHIR Access Verified
</div>

<div class="patient-card">

<div class="badge">
FHIR Connected
</div>

<div class="patient-name">
${patientName}
</div>

<div class="patient-id">
Patient ID: ${patient}
</div>

<div class="grid">

<div class="info-card">
<div class="label">Gender</div>
<div class="value">${gender}</div>
</div>

<div class="info-card">
<div class="label">Date of Birth</div>
<div class="value">${birthDate}</div>
</div>

<div class="info-card">
<div class="label">Email</div>
<div class="value">${email}</div>
</div>

<div class="info-card">
<div class="label">Phone</div>
<div class="value">${phone}</div>
</div>

<div class="info-card">
<div class="label">Primary Practitioner</div>
<div class="value">${practitioner}</div>
</div>

<div class="info-card">
<div class="label">Address</div>
<div class="value">${address}</div>
</div>

</div>

</div>

<div class="footer">
SMART Launch Successful • Patient Context Retrieved • FHIR API Call Successful
</div>

</div>

</body>
</html>
    `);

  } catch (err) {

    console.error(
      "Token Error:",
      err.response?.data || err.message
    );

    res.status(500).send(`
      <h2>SMART Launch Failed</h2>
      <pre>${JSON.stringify(
        err.response?.data || err.message,
        null,
        2
      )}</pre>
    `);
  }
});

// 🚀 Start server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
