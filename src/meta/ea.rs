//! NTFS named extended attributes. Handles are synchronous (no OVERLAPPED).
use super::{open_target, stream_path};
use std::ffi::c_void;
use std::fs::{File, OpenOptions};
use std::io::{self, Error, ErrorKind, Read};
use std::os::windows::{fs::OpenOptionsExt, io::AsRawHandle};
use std::path::Path;
use std::ptr::null_mut;

#[repr(C)]
#[derive(Default)]
struct IoStatus {
    status_or_pointer: usize,
    information: usize,
}

#[link(name = "ntdll")]
extern "system" {
    fn NtQueryEaFile(
        file: *mut c_void,
        iosb: *mut IoStatus,
        buffer: *mut u8,
        length: u32,
        single: u8,
        names: *const u8,
        names_length: u32,
        index: *mut u32,
        restart: u8,
    ) -> i32;
    fn NtSetEaFile(file: *mut c_void, iosb: *mut IoStatus, buffer: *const u8, length: u32) -> i32;
    fn RtlNtStatusToDosError(status: i32) -> u32;
}

fn check(status: i32) -> io::Result<()> {
    if status == 0 {
        return Ok(());
    }
    // SAFETY: maps a scalar NTSTATUS, no borrowed storage.
    let error = Error::from_raw_os_error(unsafe { RtlNtStatusToDosError(status) } as i32);
    Err(Error::new(
        error.kind(),
        format!("Windows EA operation failed ({status:#x}): {error}"),
    ))
}

fn validate(name: &str) -> io::Result<()> {
    crate::properties::validate_namespace(name).map_err(|e| Error::new(ErrorKind::InvalidInput, e))
}

// FILE_FULL_EA_INFORMATION consists of an 8-byte header, a NUL-terminated
// name, and the value. Zero value length means deletion, including on lookup.
const LIMIT: usize = 65536 - 5;
fn query(file: &File, name: &str) -> io::Result<Option<Vec<u8>>> {
    // FILE_GET_EA_INFORMATION: NextEntryOffset, EaNameLength, EaName, NUL.
    let mut names = vec![0; 5 + name.len() + 1];
    names[4] = name.len() as u8;
    names[5..5 + name.len()].copy_from_slice(name.as_bytes());
    let mut iosb = IoStatus::default();
    let mut bytes = vec![0u8; 65536];
    // SAFETY: all buffers and the open handle outlive the synchronous call.
    let status = unsafe {
        NtQueryEaFile(
            file.as_raw_handle(),
            &mut iosb,
            bytes.as_mut_ptr(),
            bytes.len() as u32,
            1,
            names.as_ptr(),
            names.len() as u32,
            null_mut(),
            1,
        )
    };
    // STATUS_NO_EAS_ON_FILE, STATUS_NONEXISTENT_EA_ENTRY, STATUS_NO_MORE_EAS
    if matches!(status as u32, 0xc0000052 | 0xc0000051 | 0x80000012) {
        return Ok(None);
    }
    check(status)?;
    let len = u16::from_le_bytes([bytes[6], bytes[7]]) as usize;
    let start = 9 + name.len();
    if iosb.information > bytes.len()
        || start + len > iosb.information
        || bytes[5] as usize != name.len()
        || !bytes[8..start - 1].eq_ignore_ascii_case(name.as_bytes())
    {
        return Err(Error::new(
            ErrorKind::InvalidData,
            "Invalid Windows EA response",
        ));
    }
    Ok((len != 0).then(|| bytes[start..start + len].to_vec()))
}

fn encode(name: &str, value: Option<&[u8]>) -> io::Result<Vec<u8>> {
    let start = 9 + name.len();
    if value.is_some_and(|v| v.is_empty() || v.len() > LIMIT - start) {
        return Err(Error::new(
            ErrorKind::InvalidInput,
            "Empty or oversized Windows EA (64 KiB shared per file)",
        ));
    }
    let data = value.unwrap_or_default();
    let mut buf = vec![0; start + data.len()];
    buf[5] = name.len() as u8;
    buf[6..8].copy_from_slice(&(data.len() as u16).to_le_bytes());
    buf[8..start - 1].copy_from_slice(name.as_bytes());
    buf[start..].copy_from_slice(data);
    Ok(buf)
}

fn set(file: &File, buf: &[u8]) -> io::Result<()> {
    let mut iosb = IoStatus::default();
    // SAFETY: one validated, bounded entry; the handle is synchronous.
    check(unsafe {
        NtSetEaFile(
            file.as_raw_handle(),
            &mut iosb,
            buf.as_ptr(),
            buf.len() as u32,
        )
    })
}

fn legacy(path: &Path, name: &str, deleting: bool) -> io::Result<Option<File>> {
    let mut options = OpenOptions::new();
    options.read(true).custom_flags(0x02000000 | 0x00200000);
    if deleting {
        // DELETE | GENERIC_READ. Deny competing writes/deletes until cleanup.
        options.access_mode(0x80010000).share_mode(1);
    }
    match options.open(stream_path(path, name)?) {
        Ok(f) => Ok(Some(f)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

fn contents(stream: &File) -> io::Result<Vec<u8>> {
    let mut data = Vec::new();
    let max = crate::properties::MAX_ENVELOPE_BYTES;
    stream.take(max as u64 + 1).read_to_end(&mut data)?;
    if data.len() > max {
        return Err(Error::new(ErrorKind::InvalidData, "Oversized legacy ADS"));
    }
    Ok(data)
}

pub(super) fn read(path: &Path, name: &str) -> io::Result<Option<Vec<u8>>> {
    validate(name)?;
    let file = open_target(path, false, false)?;
    if let Some(data) = query(&file, name)? {
        return Ok(Some(data));
    }
    legacy(path, name, false)?
        .as_ref()
        .map(contents)
        .transpose()
}

pub(super) fn write(path: &Path, name: &str, value: Option<&[u8]>) -> io::Result<()> {
    validate(name)?;
    let file = open_target(path, true, false)?;
    if legacy(path, name, false)?.is_some() {
        return Err(Error::new(
            ErrorKind::AlreadyExists,
            format!("Legacy ADS {name} present. Run hexis migrate before editing"),
        ));
    }
    if value.is_none() && query(&file, name)?.is_none() {
        return Ok(());
    }
    set(&file, &encode(name, value)?)
}

/// Copy an existing JSON stream to EA and remove only that same stream
/// after byte-for-byte verification. Returns false when no stream exists.
pub fn migrate_ads(path: &Path, name: &str, dry_run: bool) -> io::Result<bool> {
    validate(name)?;
    let guard = open_target(path, false, false)?;
    let Some(stream) = legacy(path, name, !dry_run)? else {
        return Ok(false);
    };
    let data = contents(&stream)?;
    serde_json::from_slice::<serde_json::Map<String, serde_json::Value>>(&data)
        .map_err(|e| Error::new(ErrorKind::InvalidData, e))?;
    let buf = encode(name, Some(&data))?;
    let file = if dry_run {
        guard
    } else {
        open_target(path, true, true)?
    };
    let existing = query(&file, name)?;
    if existing.as_ref().is_some_and(|v| v != &data) {
        return Err(Error::new(
            ErrorKind::AlreadyExists,
            "EA and ADS differ; both preserved",
        ));
    }
    if dry_run {
        return Ok(true);
    }
    let modified = file.metadata()?.modified()?;
    if existing.is_none() {
        set(&file, &buf)?;
    }
    if query(&file, name)?.as_ref() != Some(&data) {
        return Err(Error::new(
            ErrorKind::InvalidData,
            "EA verification failed; ADS retained",
        ));
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn SetFileInformationByHandle(
            file: *mut c_void,
            class: u32,
            info: *const u8,
            size: u32,
        ) -> i32;
    }
    // FileDispositionInfo, FILE_DISPOSITION_INFO.DeleteFile = TRUE.
    // SAFETY: use the same locked stream handle, never delete by path.
    if unsafe { SetFileInformationByHandle(stream.as_raw_handle(), 4, &1, 1) } == 0 {
        return Err(Error::last_os_error());
    }
    drop(stream);
    if file.metadata()?.modified()? != modified {
        file.set_modified(modified)?;
    }
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    const KEY: &str = "space.eidos.meta";
    #[test]
    fn ea_preserves_time_content_and_sibling_keys() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("video");
        std::fs::write(&p, b"main").unwrap();
        let past = std::time::UNIX_EPOCH + std::time::Duration::from_secs(1_500_000_000);
        std::fs::OpenOptions::new()
            .write(true)
            .open(&p)
            .unwrap()
            .set_modified(past)
            .unwrap();
        write(&p, "other", Some(b"other")).unwrap();
        for value in [Some(&b"{}"[..]), Some(&b"{\"n\":2}"[..]), None] {
            write(&p, KEY, value).unwrap();
            assert_eq!(read(&p, KEY).unwrap().as_deref(), value);
            assert_eq!(read(&p, "other").unwrap().unwrap(), b"other");
            assert_eq!(std::fs::metadata(&p).unwrap().modified().unwrap(), past);
            assert_eq!(std::fs::read(&p).unwrap(), b"main");
            assert!(legacy(&p, KEY, false).unwrap().is_none());
        }
    }
    #[test]
    fn migration_checks_before_deleting() {
        let tmp = tempfile::tempdir().unwrap();
        let p = tmp.path().join("movie");
        std::fs::write(&p, b"main").unwrap();
        let ads = stream_path(&p, KEY).unwrap();
        std::fs::write(&ads, b"{ }").unwrap();
        let before = std::fs::metadata(&p).unwrap().modified().unwrap();
        assert_eq!(read(&p, KEY).unwrap().unwrap(), b"{ }");
        assert!(write(&p, KEY, None).is_err());
        assert!(migrate_ads(&p, KEY, true).unwrap());
        assert!(query(&open_target(&p, false, false).unwrap(), KEY)
            .unwrap()
            .is_none());
        assert!(migrate_ads(&p, KEY, false).unwrap());
        assert_eq!(std::fs::metadata(&p).unwrap().modified().unwrap(), before);
        assert!(!migrate_ads(&p, KEY, false).unwrap());
        assert_eq!(read(&p, KEY).unwrap().unwrap(), b"{ }");
        for bytes in [
            b"{}".to_vec(),
            b"broken".to_vec(),
            format!("{{\"k\":\"{}\"}}", "a".repeat(65536)).into_bytes(),
        ] {
            std::fs::write(&ads, &bytes).unwrap();
            assert!(migrate_ads(&p, KEY, false).is_err());
            assert_eq!(std::fs::read(&ads).unwrap(), bytes);
            assert_eq!(read(&p, KEY).unwrap().unwrap(), b"{ }");
        }
    }
}
