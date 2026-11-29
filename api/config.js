// Vercel serverless function: exposes the PUBLIC Supabase settings from environment variables.
// Set SUPABASE_URL and SUPABASE_ANON_KEY in Vercel > Project > Settings > Environment Variables
// (and in .env.local for `vercel dev`).
// Only the anon key belongs here. It is meant to be public; Row Level Security protects the data.
// NEVER add the service_role key to this project.
module.exports = (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    SUPABASE_URL: process.env.SUPABASE_URL || "",
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || ""
  });
};
