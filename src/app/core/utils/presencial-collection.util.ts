/** Premio presencial de una participación física aún no cobrada online. */
export function isPresencialPrizeCollection(participation: any): boolean {
  if (!participation) {
    return false;
  }

  const prize = Number(participation.premio ?? 0);
  const won = prize > 0 || !!participation.has_won;
  if (!won) {
    return false;
  }

  if (participation.draw_status && participation.draw_status !== 'completed') {
    return false;
  }

  return participation.block_reason === 'mode_presencial'
    || !!String(participation.presencial_contact?.formatted || '').trim();
}

export function presencialCollectionText(participation: any): string {
  if (!isPresencialPrizeCollection(participation)) {
    return '';
  }

  return String(
    participation.presencial_contact?.formatted
    || participation.user_message
    || ''
  ).trim();
}
