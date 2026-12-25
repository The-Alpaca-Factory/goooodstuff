import { apiError, jsonResponse } from '../http';
import { log } from '../log';
import type { RouteContext } from '../types';

// The only input is the User id from the verified token, so nobody can name another User
export async function handleDeleteEmptyUser(ctx: RouteContext) {
  if (!ctx.createServiceClient) {
    log('error', 'api not configured', { path: '/api/account/delete-empty' });
    return apiError('Function is not configured', 500);
  }
  const { data, error } = await ctx
    .createServiceClient()
    .rpc('delete_empty_user', { p_user_id: ctx.userId });
  if (error) {
    log('error', 'delete empty user failed', { code: error.code });
    return apiError('Could not delete the User', 500);
  }
  if (data !== true) {
    return apiError('user_not_empty', 409);
  }
  return jsonResponse({ deleted: true });
}
