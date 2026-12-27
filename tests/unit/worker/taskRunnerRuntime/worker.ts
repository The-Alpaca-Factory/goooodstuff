export { TaskRunner } from '../../../../worker/taskRunner';

export default {
  fetch: (req, _env, ctx) =>
    ctx.exports.TaskRunner.getByName('test').fetch(req),
} satisfies ExportedHandler;
