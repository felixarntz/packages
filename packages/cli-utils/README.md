# @felixarntz/cli-utils

Utility functions for TypeScript CLI tools, using Stricli and Inquirer.

## Setup

```bash
npm i @felixarntz/cli-utils
```

## Features

- **Stricli helpers:** Utilities to simplify working with [Stricli](https://www.npmjs.com/package/@stricli/core), such as registering commands and reading flags and positional arguments from handlers.
- **Inquirer helpers:** Utilities to simplify working with [Inquirer](https://www.npmjs.com/package/inquirer), such as prompting for missing command options.
- **File system:** Async wrappers for common file system operations like checking if a file exists, reading/writing text files, etc.
- **Logger:** A simple logger with support for different log levels (debug, info, success, warn, error) and colored output, logging to stderr.
- **Output:** Utilities for printing command output to stdout.
- **Paths:** Utilities for working with file paths, such as normalizing absolute paths.
- **Heartbeat:** A utility to run a long-running task with a periodic "heartbeat" log message.
