// Checks the API's production environment WITHOUT starting the API or reaching the database.
// Runs inside the image that is about to be deployed, with the same env file the API will use:
//   docker compose run --rm --no-deps api node dist/cli/check-env.js
// Exit 1 on errors (the API would not start, or would start unsafe); warnings never fail it.
import { productionReadiness } from '../config/production-readiness.js';
import { validateEnv } from '../config/env.schema.js';

try {
  const env = validateEnv(process.env);
  const { errors, warnings } = productionReadiness(process.env, env);
  for (const warning of warnings) console.warn(`AVISO  ${warning}`);
  for (const error of errors) console.error(`ERROR  ${error}`);
  if (errors.length > 0) process.exit(1);
  console.warn(`Entorno de la API válido (${warnings.length} avisos).`);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
