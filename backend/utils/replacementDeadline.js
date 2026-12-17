export const getReplacementResponseDeadline = (createdAt) => {
  const timestamp = new Date(createdAt).getTime();
  if (!Number.isFinite(timestamp)) throw new TypeError('createdAt must be a valid date');
  return new Date(timestamp + 10 * 60 * 1000);
};
