export const SUPPORT_LOG_METHOD = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export const API_ENV = {
  local: 'local',
  develop: 'develop',
  staging: 'staging',
  production: 'production',
};

export const IGNORE_ENDPOINT = ['GET'];

export const EXCEPTION_LOG_ENV = [API_ENV.local, API_ENV.develop];

export const LOG_PREFIX = {
  USER: 'USER',
  ADMIN: 'ADMIN',
  OTHER: 'OTHER',
};
