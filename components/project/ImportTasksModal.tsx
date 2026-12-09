'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Project, TaskPriority, TaskStatus, User } from '@/lib/types';
import { getBogotaDayKey } from '@/lib/dateUtils';
import {
  ImportedTaskDraft,
  ParseScheduleResult,
  ScheduleDateMode,
  parseScheduleText,
} from '@/lib/scheduleImporter';
import {
  X,
  Upload,
  Calendar as CalendarIcon,
  Check,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  FileText,
  Clock,
  Layers,
  Trash2,
} from 'lucide-react';
import { HudDatePicker } from '@/components/ui/HudDatePicker';

interface ImportTasksModalProps {
  isOpen: boolean;
  onClose: () => void;
  projects: Project[];
  activeProject: Project | null;
  users: User[];
  currentUser: User;
  onImportTasks: (
    targetProjectId: string,
    drafts: ImportedTaskDraft[]
  ) => Promise<void>;
}

const SAMPLE_SCHEDULE = `Día 1\tMié 9 dic\t01\t1h 30m\tFundamentos de la plataforma Appian y objetos principales.
Día 2\tJue 10 dic\t02\t1h 40m\tArquitectura, planificación de objetivos, grupos y registros.
Día 3\tVie 11 dic\t03, 04, 05\t2h 00m\tCreación de app, seguridad por capas y Lab Paso a Paso #1.`;

export const ImportTasksModal: React.FC<ImportTasksModalProps> = ({
  isOpen,
  onClose,
  projects,
  activeProject,
  users,
  currentUser,
  onImportTasks,
}) => {
  const todayBogota = useMemo(() => getBogotaDayKey(new Date().toISOString()), []);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'input' | 'preview'>('input');
  const [rawText, setRawText] = useState('');
  const [targetProjectId, setTargetProjectId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(todayBogota);
  const [dateMode, setDateMode] = useState<ScheduleDateMode>('sequential');
  const [defaultPriority, setDefaultPriority] = useState<TaskPriority>('media');
  const [defaultStatus, setDefaultStatus] = useState<TaskStatus>('iniciado');
  const [defaultAssignedTo, setDefaultAssignedTo] = useState<string>(currentUser.id);
  const [parseResult, setParseResult] = useState<ParseScheduleResult | null>(null);
  const [drafts, setDrafts] = useState<ImportedTaskDraft[]>([]);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setStep('input');
    setError('');
    setParseResult(null);
    setDrafts([]);
    setStartDate(getBogotaDayKey(new Date().toISOString()));
    setTargetProjectId(activeProject?.id || projects[0]?.id || 'proj-default');
    setDefaultAssignedTo(currentUser.id);
    setDefaultPriority('media');
    setDefaultStatus('iniciado');
    setDateMode('sequential');
  }, [isOpen, activeProject?.id, projects, currentUser.id]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === targetProjectId) || activeProject || projects[0] || null,
    [projects, targetProjectId, activeProject]
  );

  const projectMembers = useMemo(() => {
    if (!selectedProject) return users.filter((u) => u.isActive !== false);
    const memberSet = new Set<string>(
      Array.isArray(selectedProject.memberIds) ? selectedProject.memberIds : []
    );
    if (selectedProject.createdBy) memberSet.add(selectedProject.createdBy);
    const filtered = users.filter((u) => memberSet.has(u.id) && u.isActive !== false);
    return filtered.length > 0 ? filtered : [currentUser];
  }, [selectedProject, users, currentUser]);

  // Ensure defaultAssignedTo stays valid for the selected project
  useEffect(() => {
    if (projectMembers.length > 0 && !projectMembers.some((m) => m.id === defaultAssignedTo)) {
      setDefaultAssignedTo(
        projectMembers.some((m) => m.id === currentUser.id)
          ? currentUser.id
          : projectMembers[0].id
      );
    }
  }, [projectMembers, defaultAssignedTo, currentUser.id]);

  const includedCount = useMemo(
    () => drafts.filter((d) => d.included && d.title.trim().length > 0).length,
    [drafts]
  );

  if (!isOpen) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setRawText(content);
      setError('');
    };
    reader.onerror = () => {
      setError('No se pudo leer el archivo seleccionado.');
    };
    reader.readAsText(file, 'UTF-8');
    e.target.value = '';
  };

  const handleAnalyze = () => {
    setError('');
    if (!targetProjectId) {
      setError('Selecciona un proyecto destino antes de continuar.');
      return;
    }
    if (!rawText.trim()) {
      setError('Pega tu cronograma o sube un archivo .csv / .txt / .md para analizar.');
      return;
    }

    const result = parseScheduleText(rawText, {
      startDate: startDate || todayBogota,
      dateMode,
      defaultPriority,
      defaultStatus,
      defaultAssignedTo,
    });

    if (result.drafts.length === 0) {
      setError('No se detectaron tareas válidas en el texto ingresado.');
      return;
    }

    setParseResult(result);
    setDrafts(result.drafts);
    setStep('preview');
  };

  const updateDraft = (id: string, patch: Partial<ImportedTaskDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const toggleAllDrafts = (checked: boolean) => {
    setDrafts((prev) => prev.map((d) => ({ ...d, included: checked })));
  };

  const handleConfirmImport = async () => {
    const validDrafts = drafts.filter((d) => d.included && d.title.trim().length > 0);
    if (validDrafts.length === 0) {
      setError('Selecciona al menos una tarea válida para importar.');
      return;
    }

    setIsSubmitting(true);
    setError('');
    try {
      await onImportTasks(targetProjectId, validDrafts);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Ocurrió un error al importar las tareas.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatBadgeLabel =
    parseResult?.format === 'day_blocks'
      ? 'Cronograma por días'
      : parseResult?.format === 'table'
      ? 'Tabla estructurada'
      : 'Lista de tareas';

  return (
    <div
      onClick={() => !isSubmitting && onClose()}
      className="fixed inset-0 z-[65] overflow-y-auto bg-black/80 backdrop-blur-md p-3 sm:p-6 flex min-h-full items-start sm:items-center justify-center font-sans"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl my-auto bg-zinc-950 border border-cyan-500/25 rounded-2xl shadow-[0_25px_70px_rgba(0,0,0,0.95)] overflow-hidden text-zinc-100 flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] animate-modal-enter"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] bg-[#070c18]/95">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-950/60 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shrink-0">
              <Upload className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-white truncate">
                Importar Cronograma al Calendario
              </h3>
              <p className="text-xs text-zinc-400 truncate">
                {step === 'input'
                  ? 'Paso 1 de 2 · Pega tu cronograma o sube un archivo y elige desde qué fecha programarlo'
                  : `Paso 2 de 2 · Revisa y ajusta las ${drafts.length} tareas detectadas antes de guardar`}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors cursor-pointer"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 custom-scrollbar">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-rose-950/40 border border-rose-500/40 rounded-xl text-rose-300 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {step === 'input' ? (
            <>
              {/* Configuration Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 rounded-xl bg-zinc-900/50 border border-white/[0.06]">
                {/* Target Project */}
                <div>
                  <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                    Proyecto destino
                  </label>
                  <select
                    value={targetProjectId}
                    onChange={(e) => setTargetProjectId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-cyan-500/60"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Start Date */}
                <div>
                  <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                    Fecha de inicio (Día 1)
                  </label>
                  <HudDatePicker
                    value={startDate}
                    onChange={(newDate) => setStartDate(newDate)}
                  />
                </div>

                {/* Date Scheduling Mode */}
                <div>
                  <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                    Distribución en calendario
                  </label>
                  <select
                    value={dateMode}
                    onChange={(e) => setDateMode(e.target.value as ScheduleDateMode)}
                    className="w-full px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-cyan-500/60"
                  >
                    <option value="sequential">1 bloque por día (desde fecha inicio)</option>
                    <option value="weekdays">Solo días hábiles (Lun–Vie)</option>
                    <option value="detected">Usar fechas del texto (si existen)</option>
                  </select>
                </div>

                {/* Default Assignee */}
                <div>
                  <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                    Responsable por defecto
                  </label>
                  <select
                    value={defaultAssignedTo}
                    onChange={(e) => setDefaultAssignedTo(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-cyan-500/60"
                  >
                    {projectMembers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Default Priority */}
                <div>
                  <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                    Prioridad inicial
                  </label>
                  <select
                    value={defaultPriority}
                    onChange={(e) => setDefaultPriority(e.target.value as TaskPriority)}
                    className="w-full px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-cyan-500/60"
                  >
                    <option value="alta">Alta</option>
                    <option value="media">Media</option>
                    <option value="baja">Baja</option>
                  </select>
                </div>

                {/* Default Status */}
                <div>
                  <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                    Estado inicial
                  </label>
                  <select
                    value={defaultStatus}
                    onChange={(e) => setDefaultStatus(e.target.value as TaskStatus)}
                    className="w-full px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-cyan-500/60"
                  >
                    <option value="iniciado">Iniciado</option>
                    <option value="trabajando">Trabajando</option>
                  </select>
                </div>
              </div>

              {/* Paste / Upload Area */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Pega tu cronograma, tabla o lista de tareas</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".txt,.csv,.tsv,.md"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/[0.08] text-[11px] text-cyan-300 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Subir .csv / .txt</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRawText(SAMPLE_SCHEDULE);
                        setError('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/[0.08] text-[11px] text-zinc-300 transition-colors cursor-pointer"
                    >
                      Ver ejemplo
                    </button>
                    {rawText && (
                      <button
                        type="button"
                        onClick={() => setRawText('')}
                        className="p-1 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-900 transition-colors cursor-pointer"
                        title="Limpiar texto"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <textarea
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  rows={8}
                  placeholder={`Pega aquí tu cronograma tal como lo copiaste (por ejemplo "Día 1 Mié 9 dic 01 1h 30m Fundamentos..."), una tabla de Excel/Markdown o una lista línea por línea.`}
                  className="w-full p-3 text-xs font-mono bg-[#050914] border border-zinc-800 focus:border-cyan-400/70 rounded-xl text-zinc-100 placeholder:text-zinc-500 focus:outline-none resize-y min-h-[160px] leading-relaxed"
                />

                <p className="mt-1.5 text-[11px] text-zinc-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                  <span>
                    Detecta automáticamente bloques <code className="text-cyan-300">Día 1, Día 2...</code> (incluso pegados sin saltos de línea), tablas TSV/CSV/Markdown y listas simples.
                  </span>
                </p>
              </div>
            </>
          ) : (
            <>
              {/* Preview Summary Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-cyan-950/25 border border-cyan-500/25 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/30 text-cyan-200 font-mono text-[11px] font-semibold">
                    {formatBadgeLabel}
                  </span>
                  <span className="text-zinc-300">
                    Destino: <strong className="text-white">{selectedProject?.name}</strong>
                  </span>
                  <span className="text-zinc-500">·</span>
                  <span className="text-cyan-300 font-mono">
                    {includedCount} de {drafts.length} seleccionadas
                  </span>
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includedCount === drafts.length && drafts.length > 0}
                    onChange={(e) => toggleAllDrafts(e.target.checked)}
                    className="rounded border-zinc-700 bg-zinc-900 text-cyan-400 focus:ring-cyan-500/30"
                  />
                  <span>Seleccionar todas</span>
                </label>
              </div>

              {parseResult?.warnings && parseResult.warnings.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs">
                  {parseResult.warnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              )}

              {/* Editable Preview Rows */}
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1 custom-scrollbar">
                {drafts.map((draft) => (
                  <div
                    key={draft.id}
                    className={`p-3 rounded-xl border transition-all ${
                      draft.included
                        ? 'bg-zinc-900/70 border-white/[0.08]'
                        : 'bg-zinc-950/40 border-white/[0.03] opacity-50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={draft.included}
                        onChange={(e) => updateDraft(draft.id, { included: e.target.checked })}
                        className="mt-1.5 rounded border-zinc-700 bg-zinc-900 text-cyan-400 cursor-pointer shrink-0"
                      />

                      <div className="flex-1 min-w-0 space-y-2">
                        {/* Title + Badges */}
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <input
                            type="text"
                            value={draft.title}
                            onChange={(e) => updateDraft(draft.id, { title: e.target.value })}
                            className="flex-1 px-2.5 py-1.5 text-xs font-medium bg-zinc-950 border border-zinc-800 focus:border-cyan-400/70 rounded-lg text-white focus:outline-none"
                          />
                          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                            {draft.modulesLabel && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-950/70 border border-indigo-500/30 text-indigo-300 text-[10px] font-mono">
                                <Layers className="w-2.5 h-2.5" />
                                {draft.modulesLabel}
                              </span>
                            )}
                            {draft.durationLabel && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-500/30 text-amber-300 text-[10px] font-mono">
                                <Clock className="w-2.5 h-2.5" />
                                {draft.durationLabel}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Metadata controls */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <HudDatePicker
                            compact
                            value={draft.dueDate}
                            onChange={(newDate) => updateDraft(draft.id, { dueDate: newDate })}
                          />

                          <select
                            value={draft.priority}
                            onChange={(e) =>
                              updateDraft(draft.id, { priority: e.target.value as TaskPriority })
                            }
                            className="px-2 py-1 text-[11px] bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 focus:outline-none"
                          >
                            <option value="alta">Prioridad: Alta</option>
                            <option value="media">Prioridad: Media</option>
                            <option value="baja">Prioridad: Baja</option>
                          </select>

                          <select
                            value={draft.assignedTo}
                            onChange={(e) => updateDraft(draft.id, { assignedTo: e.target.value })}
                            className="px-2 py-1 text-[11px] bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 focus:outline-none"
                          >
                            {projectMembers.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-between gap-2.5 px-5 py-3.5 border-t border-white/[0.08] bg-zinc-950/95">
          {step === 'preview' ? (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setError('');
                setStep('input');
              }}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-300 hover:text-white hover:bg-zinc-800 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Editar texto</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              Cancelar
            </button>

            {step === 'input' ? (
              <button
                type="button"
                onClick={handleAnalyze}
                className="px-4 py-1.5 bg-gradient-to-r from-cyan-400 to-cyan-500 hover:from-cyan-300 hover:to-cyan-400 text-zinc-950 text-xs font-bold rounded-lg shadow-[0_0_15px_rgba(6,182,212,0.35)] transition-all active:scale-[0.98] flex items-center gap-1.5 cursor-pointer"
              >
                <span>Previsualizar tareas</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={isSubmitting || includedCount === 0}
                onClick={handleConfirmImport}
                className="px-4 py-1.5 bg-gradient-to-r from-emerald-400 to-cyan-400 hover:from-emerald-300 hover:to-cyan-300 text-zinc-950 text-xs font-bold rounded-lg shadow-[0_0_18px_rgba(16,185,129,0.35)] transition-all active:scale-[0.98] disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>
                  {isSubmitting
                    ? 'Importando...'
                    : `Importar ${includedCount} ${includedCount === 1 ? 'tarea' : 'tareas'}`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
