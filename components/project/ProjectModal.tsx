'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Project, User } from '@/lib/types';
import {
  X,
  FolderKanban,
  Check,
  Users,
  Shield,
  Trash2,
  AlertTriangle,
  Info,
  Layers,
  Search,
} from 'lucide-react';

const COLOR_PALETTE = [
  { hex: '#06b6d4', name: 'Cyan Neón', glow: 'shadow-[0_0_12px_#06b6d4]' },
  { hex: '#6366f1', name: 'Índigo Cibernético', glow: 'shadow-[0_0_12px_#6366f1]' },
  { hex: '#d946ef', name: 'Fucsia Synthwave', glow: 'shadow-[0_0_12px_#d946ef]' },
  { hex: '#10b981', name: 'Esmeralda Matrix', glow: 'shadow-[0_0_12px_#10b981]' },
  { hex: '#f59e0b', name: 'Ámbar Terminal', glow: 'shadow-[0_0_12px_#f59e0b]' },
  { hex: '#f43f5e', name: 'Rosa Neón', glow: 'shadow-[0_0_12px_#f43f5e]' },
];

interface ProjectModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  users: User[];
  editingProject?: Project | null;
  onSaveProject: (data: {
    name: string;
    description?: string;
    color: string;
    memberIds: string[];
  }) => Promise<void>;
  onDeleteProject?: (projectId: string) => Promise<void>;
}

export const ProjectModal: React.FC<ProjectModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  users,
  editingProject,
  onSaveProject,
  onDeleteProject,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#06b6d4');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [memberFilter, setMemberFilter] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (editingProject) {
      setName(editingProject.name);
      setDescription(editingProject.description || '');
      // Asegurar que el creador, miembros activos y miembros con invitación pendiente estén seleccionados
      const initialMembers = new Set([
        ...(editingProject.memberIds || []),
        ...(editingProject.pendingMemberIds || []),
      ]);
      if (editingProject.createdBy) {
        initialMembers.add(editingProject.createdBy);
      }
      setSelectedMembers(Array.from(initialMembers));
    } else {
      setName('');
      setDescription('');
      setColor('#06b6d4');
      // Para nuevo proyecto, preseleccionar al usuario actual
      setSelectedMembers([currentUser.id]);
    }
    setError('');
    setShowDeleteConfirm(false);
    setMemberFilter('');
  }, [editingProject, currentUser, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const isEditing = Boolean(editingProject);

  // Filtrado de usuarios: al crear nuevo proyecto NO se muestra ninguno si la búsqueda está vacía
  const filteredUsers = useMemo(() => {
    const q = memberFilter.trim().toLowerCase();
    if (!q) {
      if (isEditing) {
        // En modo edición, mostrar únicamente los miembros ya vinculados al proyecto
        return users.filter((u) => selectedMembers.includes(u.id));
      }
      // Al crear nuevo proyecto, lista vacía hasta que el usuario empiece a buscar
      return [];
    }
    return users.filter(
      (u) =>
        u.isActive !== false &&
        ((u.name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q))
    );
  }, [users, memberFilter, isEditing, selectedMembers]);

  if (!isOpen) return null;

  const isDefaultProject = editingProject?.id === 'proj-default';
  const canDelete =
    isEditing &&
    !isDefaultProject &&
    (editingProject?.createdBy === currentUser.id ||
      (currentUser.role === 'admin' &&
        Array.isArray(editingProject?.memberIds) &&
        editingProject.memberIds.includes(currentUser.id)));

  const toggleMember = (userId: string) => {
    // Si es el creador del proyecto, no se puede desmarcar
    const creatorId = editingProject ? editingProject.createdBy : currentUser.id;
    if (userId === creatorId) return;

    setSelectedMembers((prev) => {
      if (prev.includes(userId)) {
        return prev.filter((id) => id !== userId);
      } else {
        return [...prev, userId];
      }
    });
  };

  const handleSelectAll = () => {
    const allActiveIds = users.filter((u) => u.isActive).map((u) => u.id);
    setSelectedMembers(allActiveIds);
  };

  const handleSelectOnlyCreator = () => {
    const creatorId = editingProject ? editingProject.createdBy : currentUser.id;
    setSelectedMembers([creatorId]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('El nombre del proyecto es obligatorio.');
      return;
    }

    const creatorId = editingProject ? editingProject.createdBy : currentUser.id;
    const finalMembers = new Set(selectedMembers);
    finalMembers.add(creatorId);

    setIsSubmitting(true);
    setError('');
    try {
      await onSaveProject({
        name: name.trim(),
        description: description.trim(),
        color,
        memberIds: Array.from(finalMembers),
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Error al guardar el proyecto.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingProject || !onDeleteProject) return;
    setIsSubmitting(true);
    try {
      await onDeleteProject(editingProject.id);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Error al eliminar el proyecto.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const creatorId = editingProject ? editingProject.createdBy : currentUser.id;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[60] overflow-y-auto bg-black/80 backdrop-blur-md p-3 sm:p-6 flex min-h-full items-start sm:items-center justify-center font-sans"
    >
      <div
        className="relative w-full max-w-xl my-auto bg-zinc-950 border border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden text-zinc-100 flex flex-col max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-3rem)] animate-modal-enter"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header - Sticky Top */}
        <div className="shrink-0 sticky top-0 z-10 flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] bg-[#070c18]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center border"
              style={{
                backgroundColor: `${color}15`,
                borderColor: `${color}40`,
              }}
            >
              <FolderKanban className="w-3.5 h-3.5" style={{ color }} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">
                {isEditing ? 'Configurar proyecto' : 'Crear nuevo proyecto'}
              </h3>
              <p className="text-xs text-zinc-400">
                {isEditing ? 'Administra miembros y atributos de este tablero' : 'Define el alcance y el equipo con quien compartirlo'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
          {error && (
            <div className="flex items-center gap-2 p-3 bg-rose-950/40 border border-rose-500/40 rounded-lg text-rose-300 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Project Name */}
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Nombre del proyecto <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Infraestructura Q4"
              className="w-full px-3 py-2 text-xs bg-zinc-950/70 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500/20 placeholder:text-zinc-500 transition-all"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1">
              Descripción o propósito (opcional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Objetivos, hitos o contexto del equipo..."
              rows={2}
              className="w-full px-3 py-2 text-xs bg-zinc-950/70 border border-zinc-800 rounded-lg text-white focus:outline-none focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500/20 placeholder:text-zinc-500 transition-all resize-none"
            />
          </div>

          {/* Color Selector */}
          <div>
            <label className="block text-xs font-medium text-zinc-300 mb-1.5">
              Color identificador
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {COLOR_PALETTE.map((c) => {
                const isSelected = color === c.hex;
                return (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setColor(c.hex)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-all active:scale-[0.98] ${
                      isSelected
                        ? 'border-white bg-zinc-800 text-white'
                        : 'border-zinc-800 bg-zinc-950/50 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Member Selection */}
          <div className="pt-1">
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-zinc-300">
                Miembros del equipo
              </label>
              <span className="text-[11px] text-zinc-500 font-mono">
                {selectedMembers.length} {selectedMembers.length === 1 ? 'miembro' : 'miembros'}
              </span>
            </div>

            {/* Chips de miembros invitados seleccionados (excluyendo creador) */}
            {selectedMembers.filter((id) => id !== creatorId).length > 0 && (
              <div className="flex flex-wrap gap-1.5 p-2 mb-2 rounded-xl bg-cyan-950/20 border border-cyan-500/20 max-h-24 overflow-y-auto custom-scrollbar">
                {selectedMembers
                  .filter((id) => id !== creatorId)
                  .map((userId) => {
                    const u = users.find((user) => user.id === userId);
                    if (!u) return null;
                    return (
                      <span
                        key={u.id}
                        className="inline-flex items-center gap-1.5 pl-1.5 pr-2 py-0.5 rounded-lg bg-cyan-950/80 border border-cyan-500/40 text-cyan-200 text-xs font-mono animate-fade-in"
                      >
                        <span className="w-4 h-4 rounded-full bg-cyan-800 flex items-center justify-center text-[9px] font-bold text-white shrink-0">
                          {u.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="truncate max-w-[130px]">{u.name}</span>
                        <button
                          type="button"
                          onClick={() => toggleMember(u.id)}
                          className="text-cyan-400 hover:text-rose-400 transition-colors ml-0.5 cursor-pointer"
                          title={`Quitar a ${u.name}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
              </div>
            )}

            {/* Buscador de usuarios por nombre o correo */}
            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={memberFilter}
                onChange={(e) => setMemberFilter(e.target.value)}
                placeholder="Buscar por nombre o correo para invitar..."
                className="w-full pl-8 pr-8 py-2 text-xs bg-zinc-950/70 border border-zinc-800 focus:border-cyan-400 rounded-lg text-white placeholder:text-zinc-500 focus:outline-none transition-colors font-mono"
              />
              {memberFilter && (
                <button
                  type="button"
                  onClick={() => setMemberFilter('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white p-0.5"
                  title="Limpiar búsqueda"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="p-2 mb-2 rounded-lg bg-cyan-950/30 border border-cyan-500/20 text-[11px] font-mono text-cyan-300/90 leading-tight">
              Los nuevos miembros añadidos recibirán una invitación y deberán aceptar para acceder a las tareas del proyecto.
            </div>

            {/* Resultados: solo cuando se digita una búsqueda o cuando se está editando */}
            {(memberFilter.trim().length > 0 || isEditing) && (
              <div className="max-h-48 overflow-y-auto space-y-1 pr-0.5 divide-y divide-white/[0.04] custom-scrollbar animate-fade-in">
                {filteredUsers.length === 0 ? (
                  <div className="text-center py-3 text-xs font-mono text-zinc-500 bg-zinc-900/30 rounded-xl border border-white/[0.04]">
                    No se encontraron usuarios con "{memberFilter}"
                  </div>
                ) : (
                  filteredUsers.map((user) => {
                    const isChecked = selectedMembers.includes(user.id);
                    const isCreator = user.id === creatorId;
                    const isActive = editingProject?.memberIds?.includes(user.id);
                    const isPending = editingProject?.pendingMemberIds?.includes(user.id);

                    return (
                      <div
                        key={user.id}
                        onClick={() => toggleMember(user.id)}
                        className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-zinc-800/40 text-zinc-100'
                            : 'hover:bg-zinc-800/20 text-zinc-400'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="relative">
                            <img
                              src={user.avatar}
                              alt={user.name}
                              className="w-6 h-6 rounded-full object-cover ring-1 ring-white/10"
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-medium truncate">{user.name}</span>
                              {isCreator ? (
                                <span className="text-[10px] bg-amber-950/60 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-medium">
                                  Creador
                                </span>
                              ) : isActive ? (
                                <span className="text-[10px] bg-emerald-950/60 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.2 rounded font-medium">
                                  Activo
                                </span>
                              ) : isPending ? (
                                <span className="text-[10px] bg-amber-950/60 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-medium flex items-center gap-0.5">
                                  ⏳ Pendiente
                                </span>
                              ) : isChecked ? (
                                <span className="text-[10px] bg-cyan-950/60 text-cyan-300 border border-cyan-500/30 px-1.5 py-0.2 rounded font-medium">
                                  Invitar
                                </span>
                              ) : null}
                            </div>
                            <p className="text-[11px] text-zinc-500 truncate">{user.email}</p>
                          </div>
                        </div>

                        <div className="text-xs">
                          {isChecked ? (
                            <Check className="w-4 h-4 text-cyan-400 stroke-[2.5]" />
                          ) : (
                            <span className="w-4 h-4 rounded border border-zinc-700 block" />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Delete Danger Zone */}
          {canDelete && (
            <div className="pt-3 border-t border-rose-950/50">
              {!showDeleteConfirm ? (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 font-medium transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar este proyecto y sus tareas</span>
                </button>
              ) : (
                <div className="p-3 bg-rose-950/30 border border-rose-500/30 rounded-lg space-y-2">
                  <div className="flex items-center gap-2 text-rose-300 text-xs font-medium">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>¿Confirmar eliminación del proyecto?</span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Esta acción eliminará el tablero y sus tareas permanentemente.
                  </p>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={isSubmitting}
                      className="px-3 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-md text-xs font-medium active:scale-[0.98]"
                    >
                      Sí, eliminar
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowDeleteConfirm(false)}
                      className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-md text-xs font-medium"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {isDefaultProject && (
            <div className="flex items-center gap-2 p-2 bg-zinc-950/50 border border-zinc-800 rounded-lg text-xs text-zinc-400">
              <Info className="w-4 h-4 shrink-0 text-zinc-400" />
              <span>
                Este es el proyecto principal por defecto del sistema. Su eliminación está restringida.
              </span>
            </div>
          )}
        </div>

        {/* Submit buttons - Sticky Footer */}
          <div className="shrink-0 sticky bottom-0 z-10 flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-white/[0.06] bg-zinc-950/95 backdrop-blur-md">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-1.5 bg-gradient-to-r from-cyan-400 to-cyan-500 hover:from-cyan-300 hover:to-cyan-400 text-zinc-950 text-xs font-bold rounded-lg shadow-[0_0_15px_rgba(6,182,212,0.35)] hover:shadow-[0_0_22px_rgba(6,182,212,0.55)] transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? 'Guardando...' : isEditing ? 'Guardar cambios' : 'Crear proyecto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
