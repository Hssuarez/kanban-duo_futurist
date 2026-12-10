import { NextRequest, NextResponse } from 'next/server';
import { Pool } from 'pg';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';

function isAuthorized(req: NextRequest): boolean {
  const configuredSecret = (process.env.SETUP_DB_SECRET || process.env.CRON_SECRET || '').trim();
  if (!configuredSecret) {
    return false;
  }

  const authHeader = req.headers.get('authorization') || '';
  const customHeader = req.headers.get('x-setup-secret') || '';
  let providedSecret = '';

  if (customHeader) {
    providedSecret = customHeader.trim();
  } else if (authHeader) {
    const parts = authHeader.split(' ');
    if (parts.length === 2 && /^Bearer$/i.test(parts[0])) {
      providedSecret = parts[1].trim();
    } else {
      providedSecret = authHeader.trim();
    }
  }

  if (!providedSecret) {
    return false;
  }

  const configuredBuffer = Buffer.from(configuredSecret, 'utf8');
  const providedBuffer = Buffer.from(providedSecret, 'utf8');

  if (configuredBuffer.length !== providedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(configuredBuffer, providedBuffer);
}

export async function GET() {
  return NextResponse.json(
    {
      success: false,
      error: 'Método no permitido. Este endpoint solo acepta peticiones POST autenticadas.',
    },
    {
      status: 405,
      headers: {
        Allow: 'POST',
      },
    }
  );
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json(
      {
        success: false,
        error: 'Acceso no autorizado al endpoint de configuración.',
      },
      { status: 403 }
    );
  }

  return handleMigration();
}

async function handleMigration() {
  const connString =
    process.env.POSTGRES_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_POSTGRES_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_POSTGRES_PRISMA_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_POSTGRES_URL_NON_POOLING;

  const host = process.env.NEXT_PUBLIC_SUPABASE_POSTGRES_HOST || process.env.POSTGRES_HOST;
  const user = process.env.NEXT_PUBLIC_SUPABASE_POSTGRES_USER || process.env.POSTGRES_USER;
  const password = process.env.NEXT_PUBLIC_SUPABASE_POSTGRES_PASSWORD || process.env.POSTGRES_PASSWORD;
  const database = process.env.NEXT_PUBLIC_SUPABASE_POSTGRES_DATABASE || process.env.POSTGRES_DATABASE || 'postgres';

  let pool: Pool;
  if (connString) {
    const sanitizedConn = connString.replace(/([?&])sslmode=[^&]+/, '$1sslmode=no-verify');
    pool = new Pool({
      connectionString: sanitizedConn,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
  } else if (host && user && password) {
    pool = new Pool({
      host,
      user,
      password,
      database,
      port: 5432,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
  } else {
    return NextResponse.json(
      {
        success: false,
        error: 'No hay credenciales de conexión a Postgres disponibles en el servidor.',
      },
      { status: 500 }
    );
  }

  try {
    const client = await pool.connect();
    try {
      const sql = `
        -- 1. Tabla de Hábitos Personales
        CREATE TABLE IF NOT EXISTS public.habits (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          challenge_id TEXT,
          title TEXT NOT NULL,
          description TEXT,
          icon TEXT DEFAULT '🎯',
          color TEXT DEFAULT '#06b6d4',
          category TEXT DEFAULT 'general',
          target_type TEXT NOT NULL DEFAULT 'boolean',
          target_value NUMERIC DEFAULT 1,
          target_unit TEXT,
          frequency TEXT DEFAULT 'daily',
          frequency_days INT[] DEFAULT '{1,2,3,4,5,6,7}',
          is_active BOOLEAN NOT NULL DEFAULT true,
          is_archived BOOLEAN NOT NULL DEFAULT false,
          display_order INT DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 2. Tabla de Registros Diarios de Hábitos (Check-ins)
        CREATE TABLE IF NOT EXISTS public.habit_logs (
          id TEXT PRIMARY KEY,
          habit_id TEXT NOT NULL REFERENCES public.habits(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          date_key TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'completed',
          numeric_value NUMERIC,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT unique_habit_user_date UNIQUE (habit_id, user_id, date_key)
        );

        -- 3. Tabla de Objetivos (Goals)
        CREATE TABLE IF NOT EXISTS public.goals (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          challenge_id TEXT,
          habit_id TEXT REFERENCES public.habits(id) ON DELETE SET NULL,
          title TEXT NOT NULL,
          description TEXT,
          month_key TEXT,
          target_type TEXT NOT NULL DEFAULT 'boolean',
          target_value NUMERIC DEFAULT 1,
          current_value NUMERIC DEFAULT 0,
          is_completed BOOLEAN NOT NULL DEFAULT false,
          due_date TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 4. Tabla de Notas Periódicas (Habit Notes)
        CREATE TABLE IF NOT EXISTS public.habit_notes (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          period_key TEXT NOT NULL,
          content TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT unique_user_period_note UNIQUE (user_id, period_key)
        );

        -- 5. Tabla de Retos Compartidos (Challenges)
        CREATE TABLE IF NOT EXISTS public.challenges (
          id TEXT PRIMARY KEY,
          created_by TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT,
          icon TEXT NOT NULL DEFAULT '🏆',
          color TEXT NOT NULL DEFAULT '#06b6d4',
          challenge_type TEXT,
          cover_image TEXT,
          start_date DATE NOT NULL,
          end_date DATE NOT NULL,
          duration_days INTEGER NOT NULL DEFAULT 30,
          mode TEXT NOT NULL DEFAULT 'competitive',
          status TEXT NOT NULL DEFAULT 'active',
          target_goal TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE IF EXISTS public.challenges
        ADD COLUMN IF NOT EXISTS challenge_type TEXT;

        -- 6. Tabla de Miembros de Retos (Challenge Members)
        CREATE TABLE IF NOT EXISTS public.challenge_members (
          id TEXT PRIMARY KEY,
          challenge_id TEXT NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'member',
          status TEXT NOT NULL DEFAULT 'pending',
          joined_at DATE NOT NULL DEFAULT CURRENT_DATE,
          accepted_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (challenge_id, user_id)
        );

        -- Garantizar columna status y accepted_at si la tabla ya existía
        ALTER TABLE IF EXISTS public.challenge_members 
        ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending';

        ALTER TABLE IF EXISTS public.challenge_members 
        ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;

        -- 7. Tabla de Hábitos de Reto (Challenge Habits)
        CREATE TABLE IF NOT EXISTS public.challenge_habits (
          id TEXT PRIMARY KEY,
          challenge_id TEXT NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          icon TEXT NOT NULL DEFAULT '🏋️',
          target_value INTEGER DEFAULT 1,
          display_order INTEGER DEFAULT 1,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 8. Tabla de Check-ins de Reto (Challenge Logs)
        CREATE TABLE IF NOT EXISTS public.challenge_logs (
          id TEXT PRIMARY KEY,
          challenge_id TEXT NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
          challenge_habit_id TEXT NOT NULL REFERENCES public.challenge_habits(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          date_key DATE NOT NULL,
          status TEXT NOT NULL DEFAULT 'completed',
          numeric_value NUMERIC,
          notes TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE (challenge_habit_id, user_id, date_key)
        );

        -- Garantizar columnas de evidencia fotográfica en challenge_logs
        ALTER TABLE IF EXISTS public.challenge_logs 
        ADD COLUMN IF NOT EXISTS evidence_url TEXT;

        ALTER TABLE IF EXISTS public.challenge_logs 
        ADD COLUMN IF NOT EXISTS evidence_file_id TEXT;

        ALTER TABLE IF EXISTS public.challenge_logs 
        ADD COLUMN IF NOT EXISTS evidence_uploaded_at TIMESTAMPTZ;

        ALTER TABLE IF EXISTS public.challenge_logs 
        ADD COLUMN IF NOT EXISTS evidence_uploaded_by TEXT;

        ALTER TABLE IF EXISTS public.challenge_logs 
        ADD COLUMN IF NOT EXISTS evidence_status TEXT NOT NULL DEFAULT 'none';

        -- 9. Tabla de Objetivos de Reto (Challenge Goals)
        CREATE TABLE IF NOT EXISTS public.challenge_goals (
          id TEXT PRIMARY KEY,
          challenge_id TEXT NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          target_value NUMERIC DEFAULT 20,
          current_value NUMERIC DEFAULT 0,
          unit TEXT DEFAULT 'sesiones',
          is_completed BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 10. Tabla de Actividades de Reto (Challenge Activities)
        CREATE TABLE IF NOT EXISTS public.challenge_activities (
          id TEXT PRIMARY KEY,
          challenge_id TEXT NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL,
          message TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'joined',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        -- 11. Columnas de Invitación en Projects
        ALTER TABLE IF EXISTS public.projects 
        ADD COLUMN IF NOT EXISTS pending_member_ids JSONB DEFAULT '[]'::jsonb;

        -- 11b. Columnas enriquecidas en Tasks (comentarios, subtareas, etiquetas, adjuntos, tiempo)
        ALTER IF EXISTS public.tasks
        ADD COLUMN IF NOT EXISTS subtasks JSONB,
        ADD COLUMN IF NOT EXISTS tags JSONB,
        ADD COLUMN IF NOT EXISTS comments JSONB,
        ADD COLUMN IF NOT EXISTS attachments JSONB,
        ADD COLUMN IF NOT EXISTS time_spent_seconds INTEGER;

        -- Índices Habit Core y Retos
        CREATE INDEX IF NOT EXISTS idx_habits_user ON public.habits(user_id);
        CREATE INDEX IF NOT EXISTS idx_habit_logs_composite ON public.habit_logs(habit_id, user_id, date_key);
        CREATE INDEX IF NOT EXISTS idx_goals_user ON public.goals(user_id);
        CREATE INDEX IF NOT EXISTS idx_habit_notes_user ON public.habit_notes(user_id, period_key);
        CREATE INDEX IF NOT EXISTS idx_challenges_status ON public.challenges(status);
        CREATE INDEX IF NOT EXISTS idx_challenge_members_user_status ON public.challenge_members(user_id, status);
        CREATE INDEX IF NOT EXISTS idx_challenge_members_challenge ON public.challenge_members(challenge_id);
        CREATE INDEX IF NOT EXISTS idx_challenge_habits_challenge ON public.challenge_habits(challenge_id);
        CREATE INDEX IF NOT EXISTS idx_challenge_logs_composite ON public.challenge_logs(challenge_id, user_id, date_key);

        -- Habilitar RLS
        ALTER TABLE public.habits ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.habit_logs ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.habit_notes ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.challenges ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.challenge_members ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.challenge_habits ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.challenge_logs ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.challenge_goals ENABLE ROW LEVEL SECURITY;
        ALTER TABLE public.challenge_activities ENABLE ROW LEVEL SECURITY;

        -- Políticas de acceso para anon / autenticados
        DROP POLICY IF EXISTS "Public access habits" ON public.habits;
        CREATE POLICY "Public access habits" ON public.habits FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access habit_logs" ON public.habit_logs;
        CREATE POLICY "Public access habit_logs" ON public.habit_logs FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access goals" ON public.goals;
        CREATE POLICY "Public access goals" ON public.goals FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access habit_notes" ON public.habit_notes;
        CREATE POLICY "Public access habit_notes" ON public.habit_notes FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access challenges" ON public.challenges;
        CREATE POLICY "Public access challenges" ON public.challenges FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access challenge_members" ON public.challenge_members;
        CREATE POLICY "Public access challenge_members" ON public.challenge_members FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access challenge_habits" ON public.challenge_habits;
        CREATE POLICY "Public access challenge_habits" ON public.challenge_habits FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access challenge_logs" ON public.challenge_logs;
        CREATE POLICY "Public access challenge_logs" ON public.challenge_logs FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access challenge_goals" ON public.challenge_goals;
        CREATE POLICY "Public access challenge_goals" ON public.challenge_goals FOR ALL USING (true) WITH CHECK (true);

        DROP POLICY IF EXISTS "Public access challenge_activities" ON public.challenge_activities;
        CREATE POLICY "Public access challenge_activities" ON public.challenge_activities FOR ALL USING (true) WITH CHECK (true);

        -- 12. Bucket de Almacenamiento Supabase Storage para Evidencias
        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES (
          'challenge-evidence',
          'challenge-evidence',
          true,
          12582912,
          ARRAY['image/jpeg', 'image/png', 'image/webp']
        )
        ON CONFLICT (id) DO UPDATE SET
          public = true,
          file_size_limit = 12582912,
          allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public Access Challenge Evidence'
          ) THEN
            CREATE POLICY "Public Access Challenge Evidence" ON storage.objects
            FOR SELECT USING (bucket_id = 'challenge-evidence');
          END IF;

          IF NOT EXISTS (
            SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow Upload Challenge Evidence'
          ) THEN
            CREATE POLICY "Allow Upload Challenge Evidence" ON storage.objects
            FOR INSERT WITH CHECK (bucket_id = 'challenge-evidence');
          END IF;

          IF NOT EXISTS (
            SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow Update Challenge Evidence'
          ) THEN
            CREATE POLICY "Allow Update Challenge Evidence" ON storage.objects
            FOR UPDATE USING (bucket_id = 'challenge-evidence');
          END IF;

          IF NOT EXISTS (
            SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Allow Delete Challenge Evidence'
          ) THEN
            CREATE POLICY "Allow Delete Challenge Evidence" ON storage.objects
            FOR DELETE USING (bucket_id = 'challenge-evidence');
          END IF;
        END $$;
      `;

      await client.query(sql);

      const bucketsRes = await client.query('SELECT * FROM storage.buckets');

      return NextResponse.json({
        success: true,
        message: 'Tablas de Habit Core, Retos Compartidos e Invitaciones verificadas exitosamente en Supabase.',
        buckets: bucketsRes.rows,
        timestamp: new Date().toISOString(),
      });
    } finally {
      client.release();
    }
  } catch (err: any) {
    console.error('Error ejecutando migración en Supabase Postgres:', err);
    return NextResponse.json(
      {
        success: false,
        error: err.message,
        code: err.code,
      },
      { status: 500 }
    );
  } finally {
    await pool.end();
  }
}
