//! A small UTF-8 CLI that accepts either a file name or standard input.
use std::{env, fs, io};

fn main() -> io::Result<()> {
    let input = match env::args().nth(1) {
        Some(name) => fs::read_to_string(name)?,
        None => io::read_to_string(io::stdin().lock())?,
    };
    println!("{}", input.split_whitespace().count());
    Ok(())
}
