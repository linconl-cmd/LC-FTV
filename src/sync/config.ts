/** Dados públicos do projeto Supabase (chave anon). A service_role nunca entra no app. */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

/** Sem URL e chave, o recurso online fica desligado e o app segue 100% local. */
export const ONLINE_CONFIGURED = SUPABASE_URL !== '' && SUPABASE_ANON_KEY !== '';
