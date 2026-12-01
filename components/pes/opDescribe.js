// How an operation reads in the changes list and in the save-conflict dialog.

export const TYPE_LABEL = {
  'bin.team.set': 'Equipo (BIN)', 'bin.player.set': 'Jugador (BIN)', 'bin.assignment.set': 'Asignación', 'bin.assignment.add': 'Alta en plantel',
  'bin.assignment.remove': 'Baja de plantel', 'edit.team.set': 'Equipo (EDIT)', 'edit.player.set': 'Jugador (EDIT)', 'edit.roster.number': 'Dorsal (EDIT)',
  'edit.roster.player': 'Plantel (EDIT)', 'edit.team.squad': 'Plantel y táctica (EDIT)', 'edit.roster.remove': 'Baja (EDIT)',
  'bin.coach.set': 'Entrenador (BIN)', 'bin.team.tactics': 'Táctica (BIN)', 'edit.coach.set': 'Entrenador (EDIT)', 'kit.set': 'Kit', 'kit.add': 'Kit nuevo', 'kit.texture.set': 'Textura de kit',
};

export const fmt = v => (v == null ? 'vacío' : typeof v === 'object' ? JSON.stringify(v) : String(v));

export function describe(op) {
  const t = op.target || {};
  const where = t.playerId != null ? `jugador ${t.playerId}` : t.coachId != null ? `entrenador ${t.coachId}` : t.assignmentId != null ? `fila ${t.assignmentId}` : t.kit ? `equipo ${t.teamId} · ${t.kit}` : `equipo ${t.teamId}${t.slot != null ? ` · lugar ${t.slot}` : ''}`;
  const what = op.field || op.key || op.slot || '';
  return `${where}${what ? ` · ${what}` : ''}`;
}

