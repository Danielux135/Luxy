// comprobaciones estructurales de las migraciones SQL.
//
// LIMITACION: estas pruebas NO ejecutan el SQL contra un Postgres real, porque
// este equipo no tiene psql ni docker. Verifican invariantes de seguridad y de
// forma que se pueden comprobar sin base de datos. Antes de aplicar las
// migraciones a un Supabase real hay que ejecutarlas en un proyecto de pruebas.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const migrationsDir = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  'supabase',
  'migrations',
);

function readMigrations(): Array<{ name: string; sql: string }> {
  return readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(migrationsDir, name), 'utf8') }));
}

const migrations = readMigrations();
const allSql = migrations.map((m) => m.sql).join('\n');

describe('migraciones - estructura', () => {
  it('existen migraciones', () => {
    expect(migrations.length).toBeGreaterThan(0);
  });

  it('estan numeradas de forma ordenable', () => {
    for (const migration of migrations) {
      expect(migration.name).toMatch(/^\d{4}_[a-z0-9_]+\.sql$/);
    }
  });

  it('los delimitadores $$ estan equilibrados en cada archivo', () => {
    for (const migration of migrations) {
      const count = (migration.sql.match(/\$\$/g) ?? []).length;
      expect(count % 2, `${migration.name} tiene $$ desequilibrados`).toBe(0);
    }
  });

  it('los parentesis estan equilibrados en cada archivo', () => {
    for (const migration of migrations) {
      // se ignoran los parentesis dentro de literales de cadena
      const sinCadenas = migration.sql.replace(/'(?:[^']|'')*'/g, "''");
      const abiertos = (sinCadenas.match(/\(/g) ?? []).length;
      const cerrados = (sinCadenas.match(/\)/g) ?? []).length;
      expect(abiertos, `${migration.name}`).toBe(cerrados);
    }
  });
});

describe('migraciones - tablas exigidas', () => {
  const tablas = [
    'telegram_updates',
    'telegram_users',
    'machines',
    'machine_tokens',
    'jobs',
    'job_events',
    'approvals',
    'provider_usage',
    'vault_users',
    'vault_sessions',
    'vault_records',
    'vault_media',
    'vault_conversations',
  ];

  it('crea todas las tablas del diseño', () => {
    for (const tabla of tablas) {
      expect(allSql, `falta la tabla ${tabla}`).toMatch(
        new RegExp(`create table if not exists public\\.${tabla}\\b`, 'i'),
      );
    }
  });

  it('update_id es unico, que es lo que da idempotencia a telegram', () => {
    expect(allSql).toMatch(/update_id\s+bigint\s+primary key/i);
  });

  it('las secuencias de eventos son unicas por trabajo', () => {
    expect(allSql).toMatch(/unique\s*\(job_id,\s*sequence\)/i);
  });

  it('el identificador corto de trabajo es unico', () => {
    expect(allSql).toMatch(/jobs_short_id_unique unique \(short_id\)/i);
  });

  it('el nombre de maquina es unico', () => {
    expect(allSql).toMatch(/machines_name_unique unique \(name\)/i);
  });
});

describe('migraciones - seguridad', () => {
  it('activa RLS en todas las tablas', () => {
    const tablas = [
      'telegram_updates',
      'telegram_users',
      'machines',
      'machine_tokens',
      'jobs',
      'job_events',
      'approvals',
      'provider_usage',
      'vault_users',
      'vault_sessions',
      'vault_records',
      'vault_media',
      'vault_conversations',
    ];
    for (const tabla of tablas) {
      expect(allSql, `RLS no activado en ${tabla}`).toMatch(
        new RegExp(`alter table public\\.${tabla}\\s+enable row level security`, 'i'),
      );
    }
  });

  it('revoca cualquier acceso a anon y authenticated', () => {
    expect(allSql).toMatch(/revoke all on all tables in schema public from anon, authenticated/i);
    expect(allSql).toMatch(
      /revoke all on all functions in schema public from anon, authenticated/i,
    );
  });

  it('no crea ninguna politica que abra el acceso publico', () => {
    // sin politicas y con RLS activo, el acceso queda denegado por defecto
    expect(allSql).not.toMatch(/create policy[\s\S]*?to\s+(anon|authenticated|public)\b/i);
  });

  it('el token de maquina se guarda solo como hash', () => {
    expect(allSql).toMatch(/token_hash\s+text not null/i);
    // no debe existir ninguna columna que guarde el token en claro
    expect(allSql).not.toMatch(/\btoken\s+text\b/i);
  });

  it('la boveda no tiene ninguna columna donde quepa texto en claro', () => {
    const vault = migrations.find((m) => m.name.includes('vault'));
    expect(vault).toBeDefined();
    // si alguien añade una de estas columnas "para poder buscar", el servidor
    // dejaria de ser incapaz de leer y pasaria a ser alguien que promete no leer
    for (const columna of ['title', 'prompt', 'mime_type', 'output_url', 'summary']) {
      expect(vault!.sql, `la boveda no puede tener columna ${columna}`).not.toMatch(
        new RegExp(`^\\s*${columna}\\s+(text|jsonb|varchar)`, 'im'),
      );
    }
  });

  it('la boveda fuerza RLS, como los tokens de maquina', () => {
    for (const tabla of [
      'vault_users',
      'vault_sessions',
      'vault_records',
      'vault_media',
      'vault_conversations',
    ]) {
      expect(allSql, `falta force row level security en ${tabla}`).toMatch(
        new RegExp(`alter table public\\.${tabla}\\s+force row level security`, 'i'),
      );
    }
  });

  it('el enum de estados de trabajo no se toca en la migracion de boveda', () => {
    const vault = migrations.find((m) => m.name.includes('vault'));
    // un registro de boveda no es un trabajo y no pasa por la cola. Se prohibe
    // MODIFICARLO, no nombrarlo: el comentario que explica por que no se toca es
    // justo lo que hay que conservar.
    expect(vault!.sql).not.toMatch(/(alter|create|drop)\s+type[\s\S]{0,80}luxy_job_status/i);
    expect(vault!.sql).not.toMatch(/add\s+value[\s\S]{0,40}luxy_job_status/i);
  });

  it('la boveda no guarda contraseñas, solo hashes', () => {
    const vault = migrations.find((m) => m.name.includes('vault'));
    // si apareciera una columna de contraseña, el servidor podria derivar las
    // llaves de cifrado y el extremo a extremo dejaria de existir (D-046)
    expect(vault!.sql).not.toMatch(/^\s*password\s+(text|jsonb)/im);
    expect(vault!.sql).not.toMatch(/^\s*master_key\s+(text|jsonb)/im);
    // la llave maestra solo puede estar CIFRADA
    expect(vault!.sql).toMatch(/wrapped_master_key\s+jsonb/i);
  });

  it('la propiedad de un registro privado es por usuario, no por boveda', () => {
    const vault = migrations.find((m) => m.name.includes('vault'));
    // D-045: con varias personas, agrupar no basta; hay que autorizar
    for (const tabla of ['vault_records', 'vault_media', 'vault_conversations']) {
      const bloque = vault!.sql.slice(vault!.sql.indexOf(`public.${tabla} (`));
      expect(bloque.slice(0, 1200), `${tabla} sin owner_user_id`).toMatch(
        /owner_user_id\s+uuid not null references public\.vault_users/i,
      );
    }
  });

  it('no contiene ningun secreto real', () => {
    expect(allSql).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/);
    expect(allSql).not.toMatch(/\d{8,}:[A-Za-z0-9_-]{30,}/);
  });
});

describe('migraciones - reclamacion atomica y leases', () => {
  it('define la funcion de reclamacion', () => {
    expect(allSql).toMatch(/create or replace function public\.luxy_claim_job/i);
  });

  it('usa FOR UPDATE SKIP LOCKED para que dos maquinas nunca cojan el mismo trabajo', () => {
    expect(allSql).toMatch(/for update skip locked/i);
  });

  it('la reclamacion devuelve como maximo un trabajo', () => {
    const funcion = allSql.slice(
      allSql.indexOf('luxy_claim_job'),
      allSql.indexOf('luxy_renew_lease'),
    );
    expect(funcion).toMatch(/limit 1/i);
  });

  it('la reclamacion ignora los trabajos con cancelacion solicitada', () => {
    const funcion = allSql.slice(
      allSql.indexOf('luxy_claim_job'),
      allSql.indexOf('luxy_renew_lease'),
    );
    expect(funcion).toMatch(/cancel_requested_at is null/i);
  });

  it('la reclamacion ignora las maquinas deshabilitadas', () => {
    const funcion = allSql.slice(
      allSql.indexOf('luxy_claim_job'),
      allSql.indexOf('luxy_renew_lease'),
    );
    expect(funcion).toMatch(/m\.enabled/i);
  });

  it('la reclamacion respeta la maquina objetivo', () => {
    const funcion = allSql.slice(
      allSql.indexOf('luxy_claim_job'),
      allSql.indexOf('luxy_renew_lease'),
    );
    expect(funcion).toMatch(/target_machine_id is null or j\.target_machine_id = p_machine_id/i);
  });

  it('solo recupera leases caducados cuando el trabajo no habia empezado', () => {
    const funcion = allSql.slice(
      allSql.indexOf('luxy_claim_job'),
      allSql.indexOf('luxy_renew_lease'),
    );
    // esta es la garantia de que no se pierden cambios locales
    expect(funcion).toMatch(/j\.started_at is null/i);
  });

  it('define la renovacion de lease restringida a la maquina propietaria', () => {
    expect(allSql).toMatch(/create or replace function public\.luxy_renew_lease/i);
    const funcion = allSql.slice(
      allSql.indexOf('luxy_renew_lease'),
      allSql.indexOf('luxy_expire_leases'),
    );
    expect(funcion).toMatch(/j\.claimed_by = p_machine_id/i);
  });

  it('el barrido marca como interrumpidos los trabajos ya empezados, sin reasignarlos', () => {
    const funcion = allSql.slice(allSql.indexOf('luxy_expire_leases'));
    expect(funcion).toMatch(/'interrupted'/i);
    expect(funcion).toMatch(/started_at is not null/i);
  });

  it('la cancelacion no borra nada: solo marca la peticion', () => {
    // se acota al CUERPO de la funcion, hasta su $$ de cierre. Cortando hasta el
    // final de todo el SQL, cualquier migracion posterior que borre algo
    // legitimo (por ejemplo purgar nonces caducados) haria fallar esta prueba
    // sin que la cancelacion hubiera cambiado.
    const inicio = allSql.indexOf('luxy_request_cancel');
    const cierre = allSql.indexOf('$$;', inicio);
    expect(cierre).toBeGreaterThan(inicio);

    const funcion = allSql.slice(inicio, cierre);
    expect(funcion).toMatch(/cancel_requested_at = coalesce/i);
    expect(funcion).not.toMatch(/delete from/i);
  });

  it('las funciones no son accesibles para anon ni authenticated', () => {
    expect(allSql).toMatch(
      /revoke all on function public\.luxy_claim_job.*from anon, authenticated/i,
    );
  });
});

describe('migraciones - indices', () => {
  it('indexa la cola de trabajos', () => {
    expect(allSql).toMatch(/create index if not exists jobs_queue_idx/i);
  });

  it('indexa los leases para el barrido periodico', () => {
    expect(allSql).toMatch(/create index if not exists jobs_lease_idx/i);
  });

  it('indexa los eventos por trabajo y secuencia', () => {
    expect(allSql).toMatch(/create index if not exists job_events_job_idx/i);
  });
});

describe('migracion 0005 - trabajos de Studio', () => {
  const studio = migrations.find((migration) => migration.name === '0005_luxy_studio_jobs.sql');

  it('desacopla la identidad de Telegram sin perder su integridad', () => {
    expect(studio).toBeDefined();
    expect(studio!.sql).toMatch(/telegram_chat_id drop not null/i);
    expect(studio!.sql).toMatch(/telegram_user_id drop not null/i);
    expect(studio!.sql).toMatch(/created_via in \('telegram', 'studio', 'mobile'\)/i);
    expect(studio!.sql).toMatch(/jobs_telegram_identity_check/i);
  });

  it('recrea la reclamacion atomica con el origen y el modelo', () => {
    expect(studio).toBeDefined();
    expect(studio!.sql).toMatch(/drop function if exists public\.luxy_claim_job/i);
    expect(studio!.sql).toMatch(/created_via\s+text/i);
    expect(studio!.sql).toMatch(/model\s+text/i);
    expect(studio!.sql).toMatch(/jobs_model_check/i);
    expect(studio!.sql).toMatch(/for update skip locked/i);
  });

  it('no depende de las tablas de Luxy Remote', () => {
    expect(studio).toBeDefined();
    expect(studio!.sql).not.toMatch(/remote_(devices|sessions|pairing_codes)/i);
  });

  it('revoca EXECUTE a PUBLIC, no solo a los roles de Supabase', () => {
    expect(studio).toBeDefined();
    expect(studio!.sql).toMatch(
      /revoke all on function public\.luxy_claim_job[\s\S]*?from public, anon, authenticated/i,
    );
    expect(studio!.sql).toMatch(
      /revoke all on function public\.luxy_request_cancel[\s\S]*?from public, anon, authenticated/i,
    );
    expect(studio!.sql).toMatch(
      /grant execute on function public\.luxy_claim_job[\s\S]*?to service_role/i,
    );
  });
});

describe('permisos de Remote para la comprobación LA-078', () => {
  const statements = migrations.find((m) => m.name === '0010_luxy_remote_grants.sql')!.sql
    .replace(/--[^\n]*/g, '').toLowerCase().split(';').map(s => s.trim().replace(/\s+/g, ' '));
  const tables = ['remote_devices', 'remote_pairing_codes', 'remote_auth_nonces', 'remote_sessions', 'remote_audit'];
  const functions = ['luxy_expire_pairing_codes()', 'luxy_purge_auth_nonces()'];

  function covered(prefix: string, suffix: string): string[] {
    return statements.filter(s => s.startsWith(prefix) && s.endsWith(suffix))
      .flatMap(s => s.slice(prefix.length, -suffix.length).split(',').map(name => name.trim())).sort();
  }

  it('retira a PUBLIC y a ambos roles de cliente los permisos sobre tablas, secuencia y mantenimiento', () => {
    const roles = ' from public, anon, authenticated';
    expect(covered('revoke all on table ', roles)).toEqual(tables.map(t => 'public.' + t).sort());
    expect(covered('revoke all on sequence ', roles)).toEqual(['public.remote_audit_id_seq']);
    expect(covered('revoke all on function ', roles)).toEqual(functions.map(f => 'public.' + f).sort());
    expect(statements[0]).toBe('begin');
    expect(statements.filter(Boolean).at(-1)).toBe('commit');
  });

  it('concede expresamente las operaciones del gateway, incluida la lectura del nonce insertado', () => {
    const service = ' to service_role';
    expect(covered('grant usage on schema ', service)).toEqual(['public']);
    expect(covered('grant select, insert, update on table ', service)).toEqual(['public.remote_devices', 'public.remote_pairing_codes']);
    expect(covered('grant select, insert on table ', service)).toEqual(['public.remote_auth_nonces']);
    expect(covered('grant insert on table ', service)).toEqual(['public.remote_audit']);
    expect(covered('grant usage on sequence ', service)).toEqual(['public.remote_audit_id_seq']);
    expect(covered('grant execute on function ', service)).toEqual(functions.map(f => 'public.' + f).sort());
    expect(statements.filter(s => s.startsWith('grant ')).every(s => s.endsWith(service))).toBe(true);
  });
});

describe('migraciones - confirmación remota', () => {
  const sql = allSql.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').toLowerCase();
  const functions = [...sql.matchAll(/create (?:or replace )?function (?:public\.)?luxy_confirm_remote_pair\b.*?\$\$;/g)];
  const definition = functions.at(-1)?.[0] ?? '';

  it('acota la comprobación a la última definición de la RPC', () => {
    expect(definition).toMatch(/^create (?:or replace )?function (?:public\.)?luxy_confirm_remote_pair\b/);
    expect(definition).toMatch(/end; \$\$;$/);
  });

  it.each([
    ['bloqueo de la invitación', /from public\.remote_pairing_codes where code = p_code for update/],
    ['clave comparada', /pairing\.claimant_public_key is distinct from p_claimant/],
    ['host emparejado', /pairing\.host_device_id <> p_host/],
    ['uso único', /pairing\.state <> 'claimed'/],
    ['caducidad', /pairing\.expires_at <= clock_timestamp\(\)/],
    ['las dos decisiones', /if pairing\.host_confirmed and pairing\.claimant_confirmed then insert into public\.remote_devices/],
    ['identidad única', /on conflict do nothing returning id into device/],
    ['sin elevación', /security invoker set search_path = ''/],
  ] as const)('exige %s y detecta su eliminación', (_name, required) => {
    expect(definition).not.toBe('');
    expect(definition).toMatch(required);
    expect(definition.replace(required, '')).not.toMatch(required);
  });

  it('reserva la ejecución de esta RPC al rol de servicio', () => {
    const revoke = /revoke all on function public\.luxy_confirm_remote_pair\([^)]*\) from public, anon, authenticated;/;
    const grant = /grant execute on function public\.luxy_confirm_remote_pair\([^)]*\) to service_role;/;
    expect(sql).toMatch(revoke);
    expect(sql).toMatch(grant);
    expect(sql.replace(revoke, '')).not.toMatch(revoke);
    expect(sql.replace(grant, '')).not.toMatch(grant);
  });
});
