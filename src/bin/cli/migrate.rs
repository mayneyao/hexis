use super::args::MigrateArgs;
use super::error::{CliError, CliErrorKind};
#[cfg(windows)]
use super::output;
#[cfg(windows)]
use serde_json::{json, Value};
#[cfg(windows)]
use std::path::Path;

#[cfg(windows)]
use fs_meta::folder_schema;
#[cfg(windows)]
use std::cell::RefCell;
#[cfg(windows)]
use std::fs;
#[cfg(windows)]
use std::path::PathBuf;

#[cfg(windows)]
struct MigrationError {
    path: PathBuf,
    attribute: String,
    message: String,
}

#[cfg(windows)]
impl MigrationError {
    fn report(&self) -> Value {
        json!({
            "path": self.path.to_string_lossy(),
            "namespace": self.attribute,
            "message": self.message,
        })
    }
}

pub fn run(namespace: &str, json_output: bool, args: MigrateArgs) -> Result<(), CliError> {
    #[cfg(not(windows))]
    {
        let _ = (namespace, json_output, args);
        Err(CliError::new(
            CliErrorKind::Unsupported,
            "hexis migrate is only supported on Windows (it migrates legacy NTFS ADS metadata to native extended attributes)",
        ))
    }

    #[cfg(windows)]
    {
        run_windows(namespace, json_output, args)
    }
}

#[cfg(windows)]
fn is_link_or_reparse(metadata: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
    metadata.file_type().is_symlink()
        || metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

#[cfg(windows)]
fn run_windows(namespace: &str, json_output: bool, args: MigrateArgs) -> Result<(), CliError> {
    let root_arg = args.path.components().as_path();
    let root_metadata =
        fs::symlink_metadata(root_arg).map_err(|error| CliError::input_io(root_arg, error))?;
    if is_link_or_reparse(&root_metadata) {
        return Err(
            CliError::invalid("migrate refuses a symbolic link or reparse point root")
                .with_path(&args.path),
        );
    }
    if !root_metadata.is_dir() && !root_metadata.is_file() {
        return Err(
            CliError::invalid("migrate requires an existing regular file or directory")
                .with_path(&args.path),
        );
    }

    let schema_attribute = folder_schema::attribute(namespace)
        .map_err(|error| CliError::from_property(&args.path, namespace, error))?;
    let root = fs::canonicalize(root_arg).map_err(|error| CliError::input_io(root_arg, error))?;

    let mut scanned = 0usize;
    let mut migrated = 0usize;
    let mut skipped = 0usize;
    let mut candidates: Vec<(PathBuf, &str)> = Vec::new();
    let errors: RefCell<Vec<MigrationError>> = RefCell::new(Vec::new());

    let walker = walkdir::WalkDir::new(&root)
        .follow_root_links(false)
        .follow_links(false)
        .into_iter();

    for entry in walker.filter_entry(|entry| {
        if entry.file_type().is_symlink() {
            return false;
        }
        match fs::symlink_metadata(entry.path()) {
            Ok(metadata) if is_link_or_reparse(&metadata) => false,
            Ok(_) => true,
            Err(error) => {
                errors.borrow_mut().push(MigrationError {
                    path: entry.path().to_path_buf(),
                    attribute: namespace.to_owned(),
                    message: format!("cannot inspect metadata: {error}"),
                });
                false
            }
        }
    }) {
        let entry = match entry {
            Ok(entry) => entry,
            Err(error) => {
                let path = error
                    .path()
                    .map(Path::to_path_buf)
                    .unwrap_or_else(|| root.clone());
                errors.borrow_mut().push(MigrationError {
                    path,
                    attribute: namespace.to_owned(),
                    message: error.to_string(),
                });
                continue;
            }
        };

        let metadata = match fs::symlink_metadata(entry.path()) {
            Ok(metadata) if is_link_or_reparse(&metadata) => continue,
            Ok(metadata) if metadata.is_dir() || metadata.is_file() => metadata,
            Ok(_) => continue,
            Err(error) => {
                errors.borrow_mut().push(MigrationError {
                    path: entry.path().to_path_buf(),
                    attribute: namespace.to_owned(),
                    message: error.to_string(),
                });
                continue;
            }
        };

        scanned += 1;
        let mut attributes = vec![namespace];
        if metadata.is_dir() {
            attributes.push(schema_attribute.as_str());
        }
        for attribute in attributes {
            match fs_meta::meta::migrate_ads(entry.path(), attribute, args.dry_run) {
                Ok(true) => {
                    migrated += 1;
                    if args.dry_run {
                        candidates.push((entry.path().to_path_buf(), attribute));
                    }
                }
                Ok(false) => skipped += 1,
                Err(error) => {
                    errors.borrow_mut().push(MigrationError {
                        path: entry.path().to_path_buf(),
                        attribute: attribute.to_owned(),
                        message: error.to_string(),
                    });
                }
            }
        }
    }

    let errors = errors.into_inner();
    let error_count = errors.len();
    if json_output {
        let candidate_values: Vec<Value> = candidates
            .iter()
            .map(|(path, attribute)| {
                json!({
                    "path": path.to_string_lossy(),
                    "namespace": attribute,
                })
            })
            .collect();
        let report = json!({
            "dry_run": args.dry_run,
            "namespace": namespace,
            "root": root.to_string_lossy(),
            "scanned": scanned,
            "migrated": migrated,
            "skipped": skipped,
            "error_count": error_count,
            "candidates": candidate_values,
            "errors": errors.iter().map(MigrationError::report).collect::<Vec<_>>(),
        });
        output::json(&report, true)?;
    } else {
        let mut lines = vec![
            format!("dry_run: {}", args.dry_run),
            format!("namespace: {namespace}"),
            format!("root: {}", root.display()),
            format!("scanned: {scanned}"),
            format!("migrated: {migrated}"),
            format!("skipped: {skipped}"),
            format!("errors: {error_count}"),
        ];
        for error in &errors {
            lines.push(format!(
                "{} [{}]: {}",
                error.path.display(),
                error.attribute,
                error.message
            ));
        }
        for (path, attribute) in &candidates {
            lines.push(format!("would migrate: {} [{}]", path.display(), attribute));
        }
        output::text_lines(&lines)?;
    }

    if error_count > 0 {
        return Err(CliError::new(
            CliErrorKind::Io,
            format!("migration failed for {error_count} attribute(s)"),
        )
        .with_path(&args.path));
    }
    Ok(())
}
