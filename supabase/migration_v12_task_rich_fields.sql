-- ========================================================
-- Migración v12: Campos enriquecidos de Tareas en Supabase
-- (subtasks, tags, comments, attachments, time_spent_seconds)
-- Idempotente y no destructiva
-- ========================================================

ALTER TABLE IF EXISTS public.tasks
  ADD COLUMN IF NOT EXISTS subtasks JSONB,
  ADD COLUMN IF NOT EXISTS tags JSONB,
  ADD COLUMN IF NOT EXISTS comments JSONB,
  ADD COLUMN IF NOT EXISTS attachments JSONB,
  ADD COLUMN IF NOT EXISTS time_spent_seconds INTEGER;
