//! Run from the repository root. Only the final job writes the updater manifest.
use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use serde_json::{json, Value};
use std::{env, error::Error, fs, path::Path};

type Result<T> = std::result::Result<T, Box<dyn Error>>;
const VERSION: &str = env!("CARGO_PKG_VERSION");

fn versions(tag: &str) -> Result<Value> {
    let config: Value = serde_json::from_str(&fs::read_to_string("src-tauri/tauri.conf.json")?)?;
    let package: Value = serde_json::from_str(&fs::read_to_string("package.json")?)?;
    if tag != format!("v{VERSION}") || package["version"] != VERSION || config["version"] != VERSION
    {
        return Err(format!(
            "Tag {tag}, Cargo {VERSION}, package.json and Tauri versions must match"
        )
        .into());
    }
    Ok(config)
}

fn decode(s: &str) -> Result<String> {
    Ok(String::from_utf8(STANDARD.decode(s.trim())?)?)
}

fn platforms(dir: &Path, key: &PublicKey, repo: &str) -> Result<Value> {
    let v = VERSION;
    let mut platforms = json!({});
    // Keep both legacy OS/arch keys and the bundle-specific keys used by Tauri.
    for (file, targets) in [
        (format!("CrysRust_{v}_x64-setup.exe"), "windows-x86_64-nsis"),
        (
            format!("CrysRust_{v}_x64_en-US.msi"),
            "windows-x86_64 windows-x86_64-msi",
        ),
        (
            format!("CrysRust_{v}_amd64.AppImage"),
            "linux-x86_64 linux-x86_64-appimage",
        ),
        (format!("CrysRust_{v}_amd64.deb"), "linux-x86_64-deb"),
        (format!("CrysRust-{v}-1.x86_64.rpm"), "linux-x86_64-rpm"),
        (
            "CrysRust_aarch64.app.tar.gz".into(),
            "darwin-aarch64 darwin-aarch64-app",
        ),
        (
            "CrysRust_x64.app.tar.gz".into(),
            "darwin-x86_64 darwin-x86_64-app",
        ),
        (format!("CrysRust_{v}_aarch64.dmg"), ""),
        (format!("CrysRust_{v}_x64.dmg"), ""),
    ] {
        let path = dir.join(&file);
        if !path.is_file() || path.metadata()?.len() == 0 {
            return Err(format!("Missing or empty release asset: {file}").into());
        }
        if targets.is_empty() {
            continue; // macOS updates use the signed archive, not the DMG.
        }
        let encoded = fs::read_to_string(dir.join(format!("{file}.sig")))?;
        let signature = Signature::decode(&decode(&encoded)?)?;
        key.verify(&fs::read(path)?, &signature, false)
            .map_err(|err| format!("Invalid updater signature for {file}: {err}"))?;
        if !signature
            .trusted_comment()
            .split('\t')
            .any(|s| s == format!("version:{v}"))
        {
            return Err(format!("Wrong signed version for {file}").into());
        }
        for platform in targets.split_whitespace() {
            platforms[platform] = json!({
                "signature": encoded.trim(),
                "url": format!("https://github.com/{repo}/releases/download/v{v}/{file}")
            });
        }
    }
    Ok(platforms)
}

fn main() -> Result<()> {
    let mut args = env::args().skip(1);
    let tag = args.next().ok_or("Expected a release tag")?;
    let config = versions(&tag)?;
    let Some(folder) = args.next() else {
        return Ok(());
    };
    let key = PublicKey::decode(&decode(
        config["plugins"]["updater"]["pubkey"]
            .as_str()
            .ok_or("Missing updater key")?,
    )?)?;
    let dir = Path::new(&folder);
    let platforms = platforms(dir, &key, &env::var("GITHUB_REPOSITORY")?)?;
    let manifest = json!({
        "version": VERSION,
        "notes": fs::read_to_string("release_notes.md")?,
        "pub_date": env::var("RELEASE_DATE")?,
        "platforms": platforms,
    });
    fs::write(
        dir.join("latest.json"),
        serde_json::to_vec_pretty(&manifest)?,
    )?;
    Ok(())
}
