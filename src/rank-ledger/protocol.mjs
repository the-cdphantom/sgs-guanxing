export const RANK_TOPIC = "cmsg.CNotifyUserOfficialRankData";
export const LOGIN_TOPIC = "cmsg.CRespLogin";
export const RANK_TOPICS = [
  RANK_TOPIC,
  LOGIN_TOPIC,
  "cmsg.CRespLogout",
  "cmsg.CNotifyLogout",
  "close",
];

const owns = (obj, name) => Object.prototype.hasOwnProperty.call(obj, name);
const scoreValue = (value) => Number.isSafeInteger(value) && value >= 0;

export function projectRankScore(topic, event) {
  if (topic !== RANK_TOPIC) return null;
  const protocol = event?.Protocol;
  if (!protocol || protocol.errCode !== 0) return null;
  const data = protocol.ProtoData;
  const row = data?.officialRankData;
  if (
    (data?.errCode ?? 0) !== 0 ||
    !row ||
    !owns(row, "score") ||
    !scoreValue(row.score)
  )
    return null;
  const breakdown = {};
  for (let type = 1; type <= 10; type++) {
    const value =
      row.officialRankScore && owns(row.officialRankScore, type)
        ? row.officialRankScore[type]
        : undefined;
    if (scoreValue(value)) breakdown[type] = value;
  }
  return { score: row.score, breakdown };
}

// The login response exposes the public in-game role ID, separate from credentials.
// Read only that numeric field. Never retain the protocol or other user fields.
export function projectLoginRole(event) {
  const protocol = event?.Protocol;
  if (!protocol || protocol.errCode !== 0) return null;
  const id = protocol.UserInfo?.ClientId,
    reported = protocol.ProtoData?.userID;
  const valid = (n) => Number.isSafeInteger(n) && n > 0;
  if (valid(id) && valid(reported) && id !== reported) return null;
  return valid(id) ? id : valid(reported) ? reported : null;
}
