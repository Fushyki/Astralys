/**
 * Estado do editor de rotação (Zustand): projeto aberto, seleção e histórico de desfazer/refazer.
 * A lógica de edição está em projectOps.ts; aqui só se orquestra histórico e seleção.
 */
import { create } from 'zustand';
import { effectiveDuration, type ActionRef, type ExtraBuff, type MemberRef, type RotationProject, type Substat } from '../../engine';
import * as ops from './projectOps';
import * as team from './teamOps';

const HISTORY_LIMIT = 100;

export interface RotationState {
  project: RotationProject | null;
  past: RotationProject[];
  future: RotationProject[];
  selectedActionId: string | null;
  selectedWindowId: string | null;
  /** Membro cujo build está aberto no editor. */
  selectedMember: number;
  /** Instante (s) marcado na régua; onde novos golpes são inseridos. */
  playhead: number;
  /** Há alterações desde que o projeto foi aberto ou salvo. */
  dirty: boolean;
  /** Painel "Golpes": como inserir (em ordem no fim ou no instante marcado) e o espaço entre golpes (s). Não entra no desfazer. */
  insertMode: ops.InsertMode;
  gap: number;
  setInsertMode: (mode: ops.InsertMode) => void;
  setGap: (gap: number) => void;
  /** Insere um golpe pelo modo e espaço atuais; devolve o id. */
  insertAction: (input: Omit<ops.NewAction, 'time'>) => string | null;
  reorderActions: (from: number, to: number) => void;
  removeActions: (ids: string[]) => void;
  makeChain: (id: string, params: { every: number }) => void;
  rebuildChain: (chainId: string, params: { start: number; every: number; until?: number }) => void;
  addExecution: (chainId: string) => void;
  dissolveChain: (chainId: string) => void;
  removeChain: (chainId: string) => void;
  reactionEveryN: (chainId: string, n: number, reaction: ActionRef['reaction']) => void;
  setWindowMode: (id: string, mode: ops.WindowMode) => void;
  setWindowAnchor: (id: string, anchor: { actionId: string; delay: number }) => void;
  setWindowLength: (id: string, length: number) => void;
  setPolestarStacks: (n: number) => void;
  duplicateWindow: (id: string) => void;

  open: (project: RotationProject) => void;
  markSaved: () => void;
  select: (id: string | null) => void;
  selectWindow: (id: string | null) => void;
  selectMember: (index: number) => void;
  setPlayhead: (t: number) => void;

  addAction: (input: ops.NewAction) => string | null;
  updateAction: (id: string, patch: Partial<Omit<ActionRef, 'id'>>) => void;
  /** Quantos golpes um buff de dano fixo atinge (número, "all" ou undefined = o do cadastro). */
  setFlatStacks: (id: string, value: number | 'all' | undefined) => void;
  resetFlat: (id: string) => void;
  setMemberPoints: (member: number, points: number, takes: (move: ActionRef['move']) => boolean, field?: 'points' | 'shots') => void;
  addExtra: (extra: ExtraBuff) => void;
  removeExtra: (index: number) => void;
  moveAction: (id: string, time: number) => void;
  /** Troca o projeto inteiro (ex.: importar uma rotação compartilhada) como uma entrada do histórico. */
  applyProject: (next: RotationProject) => void;
  /** Empurra tudo que está à direita de `at` por `delta` segundos (a plano de combate). */
  pushFrom: (at: number, delta: number) => void;
  removeAction: (id: string) => void;
  duplicateAction: (id: string) => void;
  rename: (name: string) => void;
  /** Marca ou desmarca o projeto como favorito no Vault (preferência: não entra no desfazer). */
  setFavorite: (favorite: boolean) => void;

  addWindow: (tag: string, start: number, length?: number) => string | null;
  updateWindow: (id: string, patch: { start?: number; end?: number; maxHits?: number | null }) => void;
  shiftWindow: (id: string, start: number) => void;
  removeWindow: (id: string) => void;
  /** Torna do usuário as janelas automáticas da faixa e seleciona a de número `index`. */
  adoptAutoWindows: (tag: string, auto: readonly (readonly [number, number])[], index: number) => void;
  setAutoWindows: (tag: string, on: boolean) => void;
  setTagSource: (id: string, source: 'manual' | 'windows') => void;
  convertProfilesToWindows: () => void;
  realign: (step?: number) => void;
  updateConfig: (patch: Partial<RotationProject['config']>) => void;
  setSourceEnabled: (id: string, enabled: boolean) => void;
  setCondition: (ids: string[], enabled: boolean, manual: string[], stacks?: { member: number; key: string; n: number }) => void;
  setElementMode: (mode: RotationProject['elementMode']) => void;
  setBuff: (toggle: ops.BuffToggle, enabled: boolean) => void;
  /** Liga ou desliga a habilidade de quem dá o buff, para todos que o recebem. */
  setGivenBuff: (baseId: string, gear: boolean, enabled: boolean) => void;
  /** Grava a configuração da calculadora de recarga (`meta.energy`), sem entrar no desfazer. */
  setEnergy: (next: RotationProject) => void;

  updateMember: (index: number, patch: Partial<MemberRef>) => void;
  /** `after` ajusta o projeto já com o membro (nome e rotação do time novo) no mesmo passo do desfazer. */
  addMember: (ref: MemberRef, after?: (next: RotationProject) => RotationProject) => void;
  removeMember: (index: number) => void;
  replaceMember: (index: number, ref: MemberRef, after?: (next: RotationProject) => RotationProject) => void;
  useManualRolls: (index: number, start: Record<Substat, number>) => void;
  useAutoRolls: (index: number) => void;
  setManualRoll: (index: number, substat: Substat, value: number) => void;

  undo: () => void;
  redo: () => void;
}

export const useRotationStore = create<RotationState>((set, get) => {
  /** Aplica uma alteração registrando o estado anterior no histórico. */
  const commit = (next: RotationProject | null, selected?: string | null) => {
    const { project, past } = get();
    if (!project || !next || next === project) return;
    set({
      project: next,
      past: [...past, project].slice(-HISTORY_LIMIT),
      future: [],
      dirty: true,
      ...(selected !== undefined ? { selectedActionId: selected } : {}),
    });
  };

  return {
    project: null,
    past: [],
    future: [],
    selectedActionId: null,
    selectedWindowId: null,
    selectedMember: 0,
    playhead: 0,
    dirty: false,
    insertMode: 'order',
    gap: ops.DEFAULT_GAP,

    open: (project) => set({ project, past: [], future: [], selectedActionId: null, selectedWindowId: null, selectedMember: 0, playhead: 0, dirty: false, insertMode: 'order' }),
    markSaved: () => set({ dirty: false }),
    select: (id) => set({ selectedActionId: id, ...(id ? { selectedWindowId: null } : {}) }),
    selectWindow: (id) => set({ selectedWindowId: id, ...(id ? { selectedActionId: null } : {}) }),
    selectMember: (index) => set({ selectedMember: index }),
    setPlayhead: (t) => set({ playhead: ops.clampTime(t) }),

    setInsertMode: (insertMode) => set({ insertMode }),
    setGap: (gap) => set({ gap: Number.isFinite(gap) ? Math.max(0.05, Math.round(gap * 100) / 100) : ops.DEFAULT_GAP }),
    insertAction: (input) => {
      const { project, insertMode, gap, playhead } = get();
      if (!project) return null;
      const next = ops.insertAction(project, input, { mode: insertMode, gap, marker: playhead });
      const created = next.actions.find((a) => !project.actions.some((b) => b.id === a.id));
      commit(next, created?.id ?? null);
      return created?.id ?? null;
    },
    reorderActions: (from, to) => {
      const { project, insertMode, gap } = get();
      if (project) commit(ops.reorderActions(project, from, to, insertMode, gap));
    },
    removeActions: (ids) => {
      const project = get().project;
      if (!project || ids.length === 0) return;
      let next = project;
      for (const id of ids) next = ops.removeAction(next, id);
      commit(next, ids.includes(get().selectedActionId ?? '') ? null : undefined);
    },
    makeChain: (id, params) => commit(get().project && ops.makeChain(get().project!, id, params)),
    rebuildChain: (chainId, params) => commit(get().project && ops.rebuildChain(get().project!, chainId, params)),
    addExecution: (chainId) => commit(get().project && ops.addExecution(get().project!, chainId)),
    dissolveChain: (chainId) => commit(get().project && ops.dissolveChain(get().project!, chainId)),
    removeChain: (chainId) => {
      const project = get().project;
      if (!project) return;
      const ids = new Set(project.actions.filter((a) => a.chainId === chainId).map((a) => a.id));
      commit(ops.removeChain(project, chainId), ids.has(get().selectedActionId ?? '') ? null : undefined);
    },
    reactionEveryN: (chainId, n, reaction) => commit(get().project && ops.reactionEveryN(get().project!, chainId, n, reaction)),
    setWindowMode: (id, mode) => {
      const project = get().project;
      if (project) commit(ops.setWindowMode(project, id, mode, effectiveDuration(project)));
    },
    setWindowAnchor: (id, anchor) => commit(get().project && ops.setWindowAnchor(get().project!, id, anchor)),
    setPolestarStacks: (n) => commit(get().project && ops.setPolestarStacks(get().project!, n)),
    setWindowLength: (id, length) => commit(get().project && ops.setWindowLength(get().project!, id, length)),
    duplicateWindow: (id) => {
      const project = get().project;
      if (!project) return;
      const { project: next, newId } = ops.duplicateWindow(project, id);
      commit(next);
      if (newId) set({ selectedWindowId: newId, selectedActionId: null });
    },

    addAction: (input) => {
      const project = get().project;
      if (!project) return null;
      const next = ops.addAction(project, input);
      const id = next.actions[next.actions.length - 1].id;
      commit(next, id);
      return id;
    },
    updateAction: (id, patch) => commit(get().project && ops.updateAction(get().project!, id, patch)),
    addExtra: (extra) => commit(get().project && ops.addExtra(get().project!, extra)),
    removeExtra: (index) => commit(get().project && ops.removeExtra(get().project!, index)),
    setFlatStacks: (id, value) => commit(get().project && ops.setFlatStacks(get().project!, id, value)),
    resetFlat: (id) => commit(get().project && ops.resetFlat(get().project!, id)),
    setMemberPoints: (member, points, takes, field) => commit(get().project && ops.setMemberPoints(get().project!, member, points, takes, field)),
    moveAction: (id, time) => commit(get().project && ops.moveAction(get().project!, id, time)),
    applyProject: (next) => commit(next, null),
    pushFrom: (at, delta) => {
      const project = get().project;
      if (!project) return;
      const next = ops.pushFrom(project, at, delta);
      if (next === project) return;
      commit(next);
      set({ playhead: ops.clampTime(at + Math.max(ops.minPush(project, at), delta)) });
    },
    removeAction: (id) => {
      const project = get().project;
      if (!project) return;
      commit(ops.removeAction(project, id), get().selectedActionId === id ? null : undefined);
    },
    duplicateAction: (id) => {
      const project = get().project;
      if (!project) return;
      const { project: next, newId } = ops.duplicateAction(project, id);
      commit(next, newId ?? undefined);
    },
    rename: (name) => commit(get().project && ops.renameProject(get().project!, name)),
    setEnergy: (next) => {
      const project = get().project;
      if (!project || project.id !== next.id) return;
      set({ project: { ...project, meta: { ...project.meta, energy: next.meta.energy } }, dirty: true });
    },
    setFavorite: (favorite) => {
      const project = get().project;
      if (!project || project.meta.favorite === favorite) return;
      set({ project: { ...project, meta: { ...project.meta, favorite, updatedAt: new Date().toISOString() } }, dirty: true });
    },

    addWindow: (tag, start, length) => {
      const project = get().project;
      if (!project) return null;
      const next = ops.addWindow(project, tag, start, length);
      const id = next.buffWindows[next.buffWindows.length - 1].id;
      commit(next);
      set({ selectedWindowId: id, selectedActionId: null });
      return id;
    },
    updateWindow: (id, patch) => commit(get().project && ops.updateWindow(get().project!, id, patch)),
    shiftWindow: (id, start) => commit(get().project && ops.shiftWindow(get().project!, id, start)),
    adoptAutoWindows: (tag, auto, index) => {
      const project = get().project;
      if (!project) return;
      const { project: next, ids } = ops.adoptAutoWindows(project, tag, auto);
      commit(next);
      if (ids[index]) set({ selectedWindowId: ids[index], selectedActionId: null });
    },
    setAutoWindows: (tag, on) => commit(get().project && ops.setAutoWindows(get().project!, tag, on)),
    removeWindow: (id) => {
      const project = get().project;
      if (!project) return;
      commit(ops.removeWindow(project, id));
      if (get().selectedWindowId === id) set({ selectedWindowId: null });
    },
    setTagSource: (id, source) => commit(get().project && ops.setTagSource(get().project!, id, source)),
    convertProfilesToWindows: () => commit(get().project && ops.windowsFromProfiles(get().project!)),
    realign: (step) => commit(get().project && ops.realignActions(get().project!, step)),
    updateConfig: (patch) => commit(get().project && ops.updateConfig(get().project!, patch)),
    setSourceEnabled: (id, enabled) => commit(get().project && ops.setSourceEnabled(get().project!, id, enabled)),
    setCondition: (ids, enabled, manual, stacks) => commit(get().project && ops.setCondition(get().project!, ids, enabled, manual, stacks)),
    setBuff: (toggle, enabled) => commit(get().project && ops.setBuffEnabled(get().project!, toggle, enabled)),
    setGivenBuff: (baseId, gear, enabled) => commit(get().project && ops.setGivenBuffEnabled(get().project!, baseId, gear, enabled)),
    setElementMode: (mode) => commit(get().project && ops.setElementMode(get().project!, mode)),

    updateMember: (index, patch) => commit(get().project && team.updateMember(get().project!, index, patch)),
    addMember: (ref, after) => {
      const project = get().project;
      if (!project) return;
      const next = team.addMember(project, ref);
      commit(next !== project && after ? after(next) : next);
      if (next !== project) set({ selectedMember: next.members.length - 1 });
    },
    removeMember: (index) => {
      const project = get().project;
      if (!project) return;
      const next = team.removeMember(project, index);
      commit(next, null);
      if (next !== project) set({ selectedMember: Math.min(get().selectedMember, next.members.length - 1), selectedWindowId: null });
    },
    replaceMember: (index, ref, after) => {
      const project = get().project;
      if (!project) return;
      const next = team.replaceMember(project, index, ref);
      commit(next !== project && after ? after(next) : next, null);
    },
    useManualRolls: (index, start) => commit(get().project && team.useManualRolls(get().project!, index, start)),
    useAutoRolls: (index) => commit(get().project && team.useAutoRolls(get().project!, index)),
    setManualRoll: (index, substat, value) => commit(get().project && team.setManualRoll(get().project!, index, substat, value)),

    undo: () => {
      const { project, past, future } = get();
      if (!project || past.length === 0) return;
      set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future], dirty: true });
    },
    redo: () => {
      const { project, past, future } = get();
      if (!project || future.length === 0) return;
      set({ project: future[0], past: [...past, project], future: future.slice(1), dirty: true });
    },
  };
});
