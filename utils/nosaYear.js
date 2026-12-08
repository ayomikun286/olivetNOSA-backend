
export const getCurrentNosaYear = () => {
  const now = new Date();

  const year = now.getFullYear();
  const month = now.getMonth(); // January = 0, November = 10

  return month >= 10 ? year + 1 : year;
};