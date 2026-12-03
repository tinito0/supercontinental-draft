// Static check (no render): the team detail reads `save` from its own useConflictSave call. In #43 the hook sat in
// the list component, and opening any team in Editor PES → Equipos threw "save is not defined".
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../components/pes/team/PesTeamWorkspace.jsx', import.meta.url), 'utf8');

it('TeamDetail declares the save it passes to the save bar', () => {
  const detail = source.slice(source.indexOf('function TeamDetail('));
  expect(detail).toMatch(/const \{ save, dialog: conflictDialog \} = useConflictSave\(pes\);/);
  expect(detail).toMatch(/onSave=\{save\}/);
});
