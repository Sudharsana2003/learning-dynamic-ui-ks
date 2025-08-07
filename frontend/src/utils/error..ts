export const getErrorMessage = (error: any) => {
  return (
     error.response.data.message ||
    error.message ||
    error.data.message ||
    JSON.stringify(error) ||
    "Something went wrong"
  );
};
