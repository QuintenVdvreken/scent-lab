import { createClient } from '@/lib/db/server';

/** Basis voor alle domein-services. Houdt de Supabase-client en auth-check bij elkaar. */
export class BaseService {
  protected async client() {
    return createClient();
  }

  protected async requireUser() {
    const s = await this.client();
    const { data: { user }, error } = await s.auth.getUser();
    if (error || !user) throw new Error('Niet ingelogd');
    return { s, user };
  }
}