// Marketplace youth-draft panel: who sees the prospects still available. Static render (react-dom/server).
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { YouthDraftPanel } from '../components/marketplace/YouthDraftPanel.jsx';

const draft = {
  pool: [{ id: 1, name: 'Elegido', position: 'DC', ovr: 85 }, { id: 2, name: 'Disponible', position: 'MO', ovr: 84 }],
  order: ['a', 'b', 'c'], picks: { a: 1 }, turnTeamId: 'b',
};
const allTeams = { a: { teamName: 'Club A' }, b: { teamName: 'Club B' }, c: { teamName: 'Club C' } };
const render = props => renderToStaticMarkup(<YouthDraftPanel draft={draft} playerById={new Map()} allTeams={allTeams} {...props} />);

describe('YouthDraftPanel', () => {
  it('lists the available prospects for the club on the clock', () => {
    const html = render({ userId: 'b' });
    expect(html).toContain('Disponible');
    expect(html).toContain('Elegir');
  });

  it('shows the others only the turn and the picks made', () => {
    const html = render({ userId: 'c' });
    expect(html).toContain('Elegido');
    expect(html).not.toContain('Disponible');
    expect(html).toContain('solo el club que está eligiendo');
  });

  it('lists everything for the admins and in the rehearsal', () => {
    expect(render({ userId: 'c', isAdmin: true })).toContain('Disponible');
    expect(render({ userId: 'c', test: true })).toContain('Disponible');
  });
});
