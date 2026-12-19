export const AI_UNAVAILABLE_MESSAGE = 'AI features are currently unavailable. Please check Settings or contact your administrator.';

export function createAiFeatureGate({ getAiSettings, logger }) {
  const respondUnavailable = (res, statusCode = 503) => res.status(statusCode).json({
    success: false,
    status: 'fail',
    code: 'AI_FEATURE_UNAVAILABLE',
    message: AI_UNAVAILABLE_MESSAGE,
  });

  return async (req, res, next) => {
    try {
      const settings = await getAiSettings();
      if (settings?.aiEnabled !== true) return respondUnavailable(res, 403);
      return next();
    } catch (err) {
      logger?.error({ err, requestId: req.requestId }, 'AI availability check failed');
      return respondUnavailable(res);
    }
  };
}