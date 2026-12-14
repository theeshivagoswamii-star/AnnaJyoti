// Public site config.
// The Supabase "anon" key is meant to be public: what visitors can read is
// limited by the Row Level Security policies in supabase/migrations/20261214000000_init.sql.
// NEVER put the "service_role" key here.
window.ANNAJYOTI_CONFIG = {
  SUPABASE_URL: "",       // e.g. https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY: "",  // Project Settings > API > anon public
  PLAY_STORE_URL: "https://play.google.com/store/apps/details?id=com.annajyoti.app",
  CONTACT_EMAIL: "support.annajyoti@gmail.com"
};
