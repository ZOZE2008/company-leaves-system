const supabaseUrl = 'https://jlardcellqgkpamfmhje.supabase.co';
const supabaseKey = 'sb_publishable_IZzmHH8Raf_qsO_bNkFeRw_Zeb_y52K';

const supabaseClient = supabase.createClient(supabaseUrl, supabaseKey, { auth: { storage: window.sessionStorage } });