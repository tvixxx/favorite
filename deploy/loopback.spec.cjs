const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");

function webConfig(t, proxy) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "favorite-proxy-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const file of ["common.sh", "docker-compose.yml", "loopback.yml"]) {
    fs.copyFileSync(path.join(__dirname, file), path.join(dir, file));
  }
  fs.mkdirSync(path.join(dir, ".state"));
  fs.writeFileSync(path.join(dir, ".env"), "");
  fs.writeFileSync(path.join(dir, ".state/nginx-ssl.conf"), "");
  if (proxy) fs.writeFileSync(path.join(dir, ".state/host-proxy"), "");
  const config = execFileSync(
    "bash",
    ["-ec", "source ./common.sh; docker compose config --format json"],
    {
      cwd: dir,
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DOMAIN: "example.test",
        POSTGRES_USER: "qa",
        POSTGRES_DB: "qa",
        POSTGRES_PASSWORD: "qa",
        JWT_SECRET: "qa",
        MEDIA_PUBLIC_BASE_URL: "https://images.example.test",
        MEDIA_S3_ENDPOINT: "https://s3.example.test",
        MEDIA_S3_BUCKET: "qa",
        MEDIA_S3_ACCESS_KEY: "qa",
        MEDIA_S3_SECRET_KEY: "qa",
      },
    },
  );
  return JSON.parse(config).services;
}

test("до переключения web сохраняет стандартные порты", (t) => {
  const { web } = webConfig(t, false);
  assert.ok(
    web.volumes.some((v) => v.source.endsWith("/.state/nginx-ssl.conf")),
  );
  assert.deepEqual(
    web.ports.map((p) => Number(p.published)),
    [80, 443],
  );
});

test("за внешним nginx доступен только локальный порт, сертификаты остаются снаружи", (t) => {
  const { web, backend, postgres } = webConfig(t, true);
  assert.deepEqual(
    web.ports.map((p) => [p.host_ip, Number(p.published), p.target]),
    [["127.0.0.1", 8081, 80]],
  );
  assert.equal(backend.ports, undefined);
  assert.equal(postgres.ports, undefined);
  assert.deepEqual(
    web.volumes.map((v) => v.target),
    ["/etc/nginx/conf.d/default.conf"],
  );
  assert.equal(web.volumes[0].read_only, true);
  assert.ok(web.volumes[0].source.endsWith("/nginx/loopback.conf"));
});
