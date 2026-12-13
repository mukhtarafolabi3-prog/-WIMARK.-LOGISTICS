/**
 * Minimal Vercel Function used to verify that the frontend and API deploy
 * together. Add application routes here or split them into additional files
 * under /api as the backend is implemented.
 */
module.exports = (_request, response) => {
  response.status(200).json({
    status: "ok",
    service: "wimark-logistics-api",
    timestamp: new Date().toISOString(),
  });
};
