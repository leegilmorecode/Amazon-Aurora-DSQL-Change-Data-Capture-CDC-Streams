// with a lambda proxy integration we return the content type ourselves, as api gateway
// only sets its own headers on errors it generates
export const getHeaders = (): Record<string, string> => {
  return {
    'Content-Type': 'application/json',
  };
};
