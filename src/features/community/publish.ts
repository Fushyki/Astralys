/** Publicar/despublicar um time na galeria da comunidade (sem conta). */
import { analyzeProject, effectiveDuration, parseProject, resolveProject, type RotationProject } from '../../engine';
import { getPublic, publishTeam, unpublishTeam } from '../../online/api';
import { cloneProject, loadStoredProject, saveProject } from '../rotation/persistence';
import type { LoadedData } from '../rotation/data';
import { withoutGear } from '../rotation/teamOps';
import { adminToken, forgetPublished, ownedPublic, publishedOf, rememberPublished } from './published';
import { hitTypeLookup, rotationHits } from '../card/cardModel';
import { buildSummary } from './teamSummary';

/** Calcula o time, publica e devolve o id público (o link é `/p/<id>`). */
export async function publishProject(p: RotationProject, data: LoadedData, author: string, turnstileToken = ''): Promise<string> {
  const r = resolveProject(p, data.game, data.effects);
  const res = analyzeProject({ team: r.team, actions: r.actions, flatEffects: r.flatEffects, ampCoefficient: r.ampCoefficient }).optimization.result;
  const avgById = new Map(res.actions.map((a) => [a.action.id, a.avg]));
  const hits = rotationHits(p, (id) => avgById.get(id) ?? 0, hitTypeLookup(r));
  const resumo = buildSummary(p, { dps: res.totals.dps, dpr: res.totals.avg, duration: effectiveDuration(p), shares: res.members.map((m) => m.share), hits });
  const { id, edit_token } = await publishTeam({
    nome: p.name, author, version: p.gameVersion, members: p.members.map((m) => m.character), resumo, dados: { ...p, meta: { ...p.meta, shared: false, favorite: false } },
    ...(turnstileToken ? { turnstile_token: turnstileToken } : {}),
  });
  rememberPublished(p.id, id, edit_token);
  return id;
}

/** Tira o time da galeria. Só funciona neste navegador, onde está o token de quem publicou (o servidor recusa qualquer outro). */
export async function unpublishPublic(publicId: string): Promise<void> {
  const own = ownedPublic(publicId);
  if (!own) throw new Error('Só quem publicou este time (neste navegador) pode removê-lo.');
  await unpublishTeam(publicId, { editToken: own.token });
  forgetPublished(own.projectId);
  const local = loadStoredProject(own.projectId);
  if (local) saveProject({ ...local, meta: { ...local.meta, shared: false } });
}

export const unpublishProject = (projectId: string): Promise<void> => {
  const rec = publishedOf(projectId);
  if (!rec) throw new Error('Este time foi publicado em outro navegador; só lá dá para removê-lo.');
  return unpublishPublic(rec.id);
};

/** "Utilizar": baixa o time da galeria e salva uma cópia nos seus Times. Devolve o id da cópia. */
export async function useTeam(publicId: string): Promise<string> {
  const meta = await getPublic(publicId);
  const copy = cloneProject(withoutGear(parseProject(meta.dados)), meta.nome);
  saveProject({ ...copy, meta: { ...copy.meta, shared: false, favorite: false } });
  return copy.id;
}

/** Moderação: o dono do site remove qualquer time da galeria. */
export const removeAsAdmin = (publicId: string): Promise<unknown> => unpublishTeam(publicId, { adminToken: adminToken() });
