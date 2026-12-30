import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const repository = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const temporary = mkdtempSync(join(tmpdir(), "dotfiles-test-"));
const home = join(temporary, "Home with 'quotes' $cash #%");
const config = join(temporary, "chezmoi.json");
mkdirSync(home);
writeFileSync(config, "{}");

after(() => {
  assert.ok(realpathSync(temporary).startsWith(realpathSync(tmpdir()) + sep));
  rmSync(temporary, { recursive: true, force: true });
});

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    timeout: 30000,
    ...options,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

function chezmoi(
  os,
  args,
  input = "",
  { arch = "arm64", distribution = "ubuntu", idLike = "" } = {},
) {
  return run(
    process.env.CHEZMOI || "chezmoi",
    [
      "--source",
      repository,
      "--destination",
      home,
      "--config",
      config,
      "--cache",
      join(temporary, "cache"),
      "--persistent-state",
      join(temporary, "state.boltdb"),
      "--override-data",
      JSON.stringify({
        chezmoi: {
          os,
          arch,
          homeDir: home,
          uid: "1000",
          osRelease: os === "linux" ? { id: distribution, idLike } : { id: "" },
        },
      }),
      ...args,
    ],
    { input },
  );
}

function render(source, os = "windows", input = "", arch = "arm64") {
  return chezmoi(
    os,
    ["execute-template", "--with-stdin", "--file", join(repository, source)],
    input,
    { arch },
  ).replace(/^# chezmoi:modify-template\r?\n/, "");
}

function parse(contents, format, os = "windows") {
  return JSON.parse(
    chezmoi(
      os,
      [
        "execute-template",
        "--with-stdin",
        `{{ .chezmoi.stdin | from${format} | toJson }}`,
      ],
      contents,
    ),
  );
}

for (const os of ["windows", "darwin", "linux"]) {
  test(`${os} selects only its own platform integration`, () => {
    const managed = chezmoi(os, ["managed", "--exclude", "externals"]);
    const paths = managed.split(/\r?\n/);
    assert.equal(
      paths.includes("AppData/Local/nvim/init.lua"),
      os === "windows",
    );
    assert.equal(
      paths.includes(".local/bin/litellm-key.cmd"),
      os === "windows",
    );
    assert.equal(
      paths.includes(".local/bin/cliproxyapi-key.cmd"),
      os === "windows",
    );
    assert.equal(
      paths.includes(".config/powershell/profile.ps1"),
      os === "windows",
    );
    assert.equal(
      paths.includes(".config/systemd/user/update-agents.timer"),
      os === "linux",
    );
    assert.equal(paths.includes(".local/bin/setup-tpm-key"), os === "linux");
    assert.equal(paths.includes(".zshenv"), os !== "windows");
    assert.equal(
      paths.includes(".local/bin/update-agents.sh"),
      os !== "windows",
    );
    assert.equal(
      paths.includes(".local/bin/update-agents.ps1"),
      os === "windows",
    );
    const scripts = paths.filter((path) => path.startsWith(".chezmoiscripts/"));
    if (os === "windows") {
      assert.ok(scripts.length > 0);
      assert.ok(
        scripts.every(
          (path) =>
            path.startsWith(".chezmoiscripts/windows/") &&
            path.endsWith(".ps1"),
        ),
      );
    } else {
      assert.ok(
        scripts.every((path) => !path.startsWith(".chezmoiscripts/windows/")),
      );
    }
    assert.equal(
      scripts.some((path) => path.startsWith(".chezmoiscripts/darwin/")),
      os === "darwin",
    );
    assert.equal(
      scripts.some((path) => path.includes("install-apt-packages")),
      os === "linux",
    );
    assert.ok(!scripts.some((path) => path.includes("install-dnf-packages")));
    assert.equal(
      scripts.includes(".chezmoiscripts/20-install-agents.sh"),
      os !== "windows",
    );

    const externals = parse(
      render(".chezmoiexternal.toml.tmpl", os),
      "Toml",
      os,
    );
    const lazy =
      os === "windows"
        ? "AppData/Local/nvim-data/chezmoi/lazy.nvim"
        : ".local/share/nvim/chezmoi/lazy.nvim";
    assert.ok(externals[lazy]);
    assert.equal(Boolean(externals[".config/zsh/antidote"]), os !== "windows");
    assert.equal(
      Boolean(externals[".config/tmux/plugins/tpm"]),
      os !== "windows",
    );

    const mise = parse(
      render("dot_config/mise/config.toml.tmpl", os),
      "Toml",
      os,
    );
    assert.equal(mise.tools["github:kunobi-ninja/kache"], "latest");
    assert.equal(
      Boolean(mise.tools["github:sargunv/starship-multi-config"]),
      os !== "windows",
    );
    assert.deepEqual(mise.settings.lockfile_platforms, [
      `${os === "darwin" ? "macos" : os}-arm64`,
    ]);

    assert.ok(paths.includes(".config/kache/config.toml"));
    const cargo = parse(render("dot_cargo/config.toml.tmpl", os), "Toml", os);
    assert.equal(cargo.build["rustc-wrapper"], "kache");
    assert.equal(cargo.env.CC_KNOWN_WRAPPER_CUSTOM, "kache");
    assert.equal(cargo.env.HOST_CC, os === "windows" ? undefined : "kache cc");
    assert.equal(
      cargo.env.HOST_CXX,
      os === "windows" ? undefined : "kache c++",
    );
  });

  for (const arch of ["amd64", "arm64"]) {
    test(`${os} ${arch} selects Blood and its bundled skill together`, () => {
      const supported =
        os === "linux" ||
        (os === "darwin" ? arch === "arm64" : arch === "amd64");
      const { tools } = parse(
        render("dot_config/mise/config.toml.tmpl", os, "", arch),
        "Toml",
        os,
      );
      assert.equal(Boolean(tools.blood), supported);
      assert.equal(Boolean(tools.clang), os === "linux");
      const managed = chezmoi(os, ["managed", "--exclude", "externals"], "", {
        arch,
      });
      assert.equal(
        managed.split(/\r?\n/).includes(".agents/skills/blood"),
        supported && os !== "windows",
      );
      if (os === "windows") {
        const installer = render(
          ".chezmoiscripts/exact_windows/run_onchange_after_15-install-mise-tools.ps1.tmpl",
          os,
          "",
          arch,
        );
        assert.equal(
          installer.includes(String.raw`share\blood\skill`),
          supported,
        );
      }
    });
  }

  test(`${os} agent settings merge preferences and render valid gateway commands`, () => {
    const claude = JSON.parse(
      render(
        "dot_claude/modify_settings.json",
        os,
        '{"model":"saved-model","theme":"dark"}',
      ),
    );
    assert.equal(claude.model, "saved-model");
    assert.equal(claude.theme, "dark");
    assert.equal(
      claude.apiKeyHelper,
      os === "windows"
        ? "cliproxyapi-key.cmd"
        : `cat ${JSON.stringify(join(home, ".config/cliproxyapi/agent-api-key"))}`,
    );
    assert.equal(
      claude.env.ANTHROPIC_BASE_URL,
      "https://litellm.home.sargunv.dev/cliproxyapi",
    );
    const litellmKeyCommand =
      os === "windows"
        ? "litellm-key.cmd"
        : `cat ${JSON.stringify(join(home, ".config/litellm/api-key"))}`;
    const codex = parse(
      render("dot_codex/modify_config.toml", os, 'model = "saved-model"'),
      "Toml",
      os,
    );
    assert.equal(codex.model, "saved-model");
    assert.equal(codex.model_provider, "cliproxyapi");
    assert.equal(
      codex.model_providers.cliproxyapi.base_url,
      "https://litellm.home.sargunv.dev/cliproxyapi/v1",
    );
    for (const [provider, key, script] of [
      ["litellm", ".config/litellm/api-key", "litellm-key.ps1"],
      [
        "cliproxyapi",
        ".config/cliproxyapi/agent-api-key",
        "cliproxyapi-key.ps1",
      ],
    ]) {
      const auth = codex.model_providers[provider].auth;
      assert.equal(auth.command, os === "windows" ? "pwsh" : "/bin/cat");
      assert.deepEqual(
        auth.args,
        os === "windows"
          ? ["-NoProfile", "-File", join(home, ".local/bin", script)]
          : [join(home, key)],
      );
    }
    const omp = parse(
      render("dot_omp/private_agent/modify_models.yml", os),
      "Yaml",
      os,
    );
    assert.equal(omp.providers.openai.apiKey, `!${litellmKeyCommand}`);
    const grok = parse(render("dot_grok/modify_config.toml", os), "Toml", os);
    assert.equal(
      grok.auth.auth_provider_command,
      os === "windows"
        ? claude.apiKeyHelper
        : join(home, ".local/bin/cliproxyapi-key"),
    );
    assert.equal(
      grok.endpoints.models_list_url,
      "https://litellm.home.sargunv.dev/cliproxyapi/v1/models",
    );
    assert.equal(grok.models.default, "grok-4.7");
    const savedGrok = parse(
      render(
        "dot_grok/modify_config.toml",
        os,
        '[models]\ndefault = "grok/grok-4.6"',
      ),
      "Toml",
      os,
    );
    assert.equal(savedGrok.models.default, "grok-4.6");
  });
}

test("Fedora selects dnf instead of apt", () => {
  const managed = chezmoi("linux", ["managed", "--exclude", "externals"], "", {
    distribution: "fedora",
  });
  assert.match(managed, /install-dnf-packages/);
  assert.doesNotMatch(managed, /install-apt-packages/);
});

test("Ubuntu derivatives select apt through ID_LIKE", () => {
  const managed = chezmoi("linux", ["managed", "--exclude", "externals"], "", {
    distribution: "linuxmint",
    idLike: "ubuntu debian",
  });
  assert.match(managed, /install-apt-packages/);
  assert.doesNotMatch(managed, /install-dnf-packages/);
});

test("agent module imports load through escaped file URLs", async () => {
  const modulePath = join(home, ".local/lib/coding-agents/litellm.mjs");
  mkdirSync(dirname(modulePath), { recursive: true });
  writeFileSync(
    modulePath,
    readFileSync(join(repository, "dot_local/lib/coding-agents/litellm.mjs")),
  );
  for (const source of [
    "dot_config/opencode/plugins/litellm.js.tmpl",
    "dot_pi/agent/extensions/litellm.ts.tmpl",
    "dot_omp/private_agent/extensions/litellm.ts.tmpl",
  ]) {
    const contents = render(source);
    const url = JSON.parse(contents.match(/from ("file:[^\n]+");/)[1]);
    assert.equal(fileURLToPath(url), modulePath);
    assert.equal(typeof (await import(url)).routeFilter, "function");
  }
});

const windows = process.platform === "win32";

test(
  "Windows credential helpers read a key through both native and shell commands",
  { skip: !windows },
  () => {
    const bin = join(home, ".local/bin");
    mkdirSync(bin, { recursive: true });
    mkdirSync(join(home, ".config/litellm"), { recursive: true });
    writeFileSync(
      join(home, ".config/litellm/api-key"),
      "test-gateway-key\r\n",
    );
    writeFileSync(
      join(bin, "litellm-key.ps1"),
      render("dot_local/bin/executable_litellm-key.ps1.tmpl"),
    );
    writeFileSync(
      join(bin, "litellm-key.cmd"),
      readFileSync(
        join(repository, "dot_local/bin/executable_litellm-key.cmd"),
      ),
    );
    const codex = parse(render("dot_codex/modify_config.toml"), "Toml");
    const auth = codex.model_providers.litellm.auth;
    assert.equal(run(auth.command, auth.args), "test-gateway-key");
    assert.equal(
      run("cmd.exe", ["/d", "/c", "litellm-key.cmd"], {
        env: { ...process.env, PATH: `${bin};${process.env.PATH}` },
      }),
      "test-gateway-key",
    );
  },
);

test(
  "Windows scripts parse without executing system setup",
  { skip: !windows },
  () => {
    const sources = run(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard"],
      { cwd: repository },
    )
      .split(/\r?\n/)
      .filter((path) => /\.ps1(?:\.tmpl)?$/.test(path));
    const directory = join(temporary, "scripts");
    mkdirSync(directory);
    for (const [index, source] of sources.entries()) {
      writeFileSync(join(directory, `${index}.ps1`), render(source));
    }
    const parser = join(temporary, "parse.ps1");
    writeFileSync(
      parser,
      `param($Directory)
$ErrorActionPreference = 'Stop'
foreach ($file in Get-ChildItem -LiteralPath $Directory -Filter '*.ps1') {
    $tokens = $null
    $errors = $null
    [System.Management.Automation.Language.Parser]::ParseFile($file.FullName, [ref]$tokens, [ref]$errors) | Out-Null
    if ($errors.Count) { throw "$($file.Name): $errors" }
}
`,
    );
    run("pwsh", ["-NoProfile", "-File", parser, directory]);
  },
);

test(
  "Windows SSH bootstrap creates a usable key and preserves it on reapply",
  { skip: !windows },
  () => {
    const script = join(temporary, "ssh-key.ps1");
    writeFileSync(
      script,
      render(
        ".chezmoiscripts/exact_windows/run_onchange_before_05-generate-ed25519-ssh-key.ps1.tmpl",
      ),
    );
    run("pwsh", ["-NoProfile", "-File", script]);
    const key = join(home, ".ssh/id_ed25519");
    const contents = readFileSync(key, "utf8");
    const publicKey = run("ssh-keygen", ["-y", "-f", key]);
    assert.ok(readFileSync(`${key}.pub`, "utf8").startsWith(publicKey));
    run("pwsh", ["-NoProfile", "-File", script]);
    assert.equal(readFileSync(key, "utf8"), contents);
  },
);

test(
  "Windows package bootstrap skips installed tools and propagates failures",
  { skip: !windows },
  () => {
    const script = join(temporary, "winget.ps1");
    writeFileSync(
      script,
      render(
        ".chezmoiscripts/exact_windows/run_onchange_after_05-install-winget-packages.ps1.tmpl",
      ),
    );
    const harness = join(temporary, "winget-test.ps1");
    writeFileSync(
      harness,
      `param($Script)
$ErrorActionPreference = 'Stop'
$script:installed = @()
function winget {
    $id = $args[[array]::IndexOf($args, '--id') + 1]
    if ($args[0] -eq 'list') {
        $global:LASTEXITCODE = if ($id -eq 'Microsoft.PowerShell') { 0 } else { 1 }
    } else {
        $script:installed += $id
        $global:LASTEXITCODE = if ($id -eq 'Git.Git') { 3010 } else { 42 }
    }
}
try {
    . $Script
    throw 'Expected installation to fail.'
} catch {
    if ($_ -notmatch 'WinGet failed to install GitHub.cli') { throw }
}
if (($script:installed -join ',') -ne 'Git.Git,GitHub.cli') {
    throw "Unexpected installs: $script:installed"
}
`,
    );
    run("pwsh", ["-NoProfile", "-File", harness, script]);
  },
);
