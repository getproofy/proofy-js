# Linting and Formatting Setup

This project uses ESLint and Prettier for code quality and formatting.

## Tools Configured

### ESLint
- **Version**: 8.57.1
- **Configuration**: `.eslintrc.json`
- **Plugins**: 
  - @typescript-eslint/parser
  - @typescript-eslint/eslint-plugin
  - eslint-plugin-prettier

### Prettier
- **Version**: 3.6.2
- **Configuration**: `.prettierrc.json`
- **Settings**:
  - Single quotes
  - Semicolons
  - 2 spaces indentation
  - 100 character line width

## Available Commands

```bash
# Run ESLint to check for issues
npm run lint

# Run ESLint and auto-fix issues
npm run lint:fix

# Format all files with Prettier
npm run format

# Check if files are formatted correctly
npm run format:check
```

## VS Code Integration

The project includes `.vscode/settings.json` with:
- Auto-format on save
- ESLint auto-fix on save
- Prettier as default formatter

### Recommended Extensions
- ESLint (`dbaeumer.vscode-eslint`)
- Prettier (`esbenp.prettier-vscode`)

## Current Linting Status

The linter currently skips files inside `__tests__` directories and files that end with `.test.ts(x)` or `.spec.ts(x)`. This helps keep the focus on production code, while still allowing you to lint tests on demand by running ESLint directly on those files.

The remaining issues flagged by ESLint are primarily:
- Control characters in regex patterns
- Unused variables

To fix auto-fixable issues, run:
```bash
npm run lint:fix
```

For manual fixes, review the output of:
```bash
npm run lint
```

## Configuration Files

- `.eslintrc.json` - ESLint rules and settings
- `.eslintignore` - Files to ignore during linting
- `.prettierrc.json` - Prettier formatting rules
- `.prettierignore` - Files to ignore during formatting
- `.vscode/settings.json` - Editor integration settings

