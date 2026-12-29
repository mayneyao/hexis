mod args;
mod commands;
mod config;
mod error;
mod output;
mod query;
mod schema_command;

use clap::{CommandFactory, FromArgMatches};
mod migrate;
use std::process::ExitCode;

pub fn main() -> ExitCode {
    let bin_name = "hexis";
    let matches = args::Cli::command()
        .name(bin_name)
        .bin_name(bin_name)
        .get_matches();
    let cli = args::Cli::from_arg_matches(&matches).unwrap_or_else(|error| error.exit());

    match commands::run(cli) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            output::print_error(&error, bin_name);
            ExitCode::from(error.exit_code())
        }
    }
}
