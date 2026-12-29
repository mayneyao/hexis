mod args;
mod commands;
mod config;
mod error;
mod output;
mod query;
mod schema_command;

use clap::{CommandFactory, FromArgMatches};
use std::path::Path;
use std::process::ExitCode;

pub fn main(force_compat: bool) -> ExitCode {
    let invoked_as_xmeta = force_compat || invoked_name_is_xmeta();
    let bin_name = if invoked_as_xmeta { "xmeta" } else { "hexis" };
    let matches = args::Cli::command()
        .name(bin_name)
        .bin_name(bin_name)
        .get_matches();
    let cli = args::Cli::from_arg_matches(&matches).unwrap_or_else(|error| error.exit());

    if invoked_as_xmeta && !cli.json {
        eprintln!("warning: 'xmeta' is deprecated; use 'hexis' instead.");
    }

    match commands::run(cli) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            output::print_error(&error, bin_name);
            ExitCode::from(error.exit_code())
        }
    }
}

fn invoked_name_is_xmeta() -> bool {
    std::env::args_os()
        .next()
        .and_then(|arg| {
            Path::new(&arg)
                .file_stem()
                .and_then(|stem| stem.to_str())
                .map(|stem| stem.eq_ignore_ascii_case("xmeta"))
        })
        .unwrap_or(false)
}
