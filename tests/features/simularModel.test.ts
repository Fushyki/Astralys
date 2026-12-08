import { describe, expect, it } from 'vitest';
import { teamsWith } from '../../src/features/simular/simularModel';

describe('Simular', () => {
  it('lista só os times com o personagem', () => {
    const teams = [{ id: 'a', members: ['Mavuika', 'Bennett'] }, { id: 'b', members: ['Diluc'] }];
    expect(teamsWith(teams, 'Bennett').map((t) => t.id)).toEqual(['a']);
    expect(teamsWith(teams, 'Nahida')).toEqual([]);
  });
});
