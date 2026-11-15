/**
 * Script to convert Figma design tokens to CSS variables.
 * 
 * This script reads `design-tokens.tokens.json` and generates a `theme.css` file.
 * It strictly separates the color system into:
 * 1. Primitive colors: Foundational hex values not to be applied directly on the UI.
 * 2. Color roles: Semantic UI colors that reference primitive colors.
 * 
 * Usage:
 *   node generate-css.js
 */

const fs = require('fs');
const path = require('path');

// --- Configuration ---
const TOKENS_FILE = path.join(__dirname, 'design-tokens.tokens.json');
const OUTPUT_FILE = path.join(__dirname, 'src', 'styles', 'theme.css');

/**
 * Formats an array of keys into a valid CSS variable name.
 * Example: ["primitive collection", "primary color palette", "primary40"] 
 *       -> "--primitive-collection-primary-color-palette-primary40"
 */
function formatToCssVar(pathArray) {
    return '--' + pathArray
        .map(key => key.replace(/\\/g, '').replace(/\s+/g, '-').toLowerCase())
        .join('-');
}

/**
 * Resolves a token's value. 
 * Converts references like {primitive collection.key color group.primary key color} 
 * into standard CSS variables like var(--primitive-collection-key-color-group-primary-key-color).
 */
function resolveValue(value, type) {
    // 1. Handle Alias/References (e.g., "{path.to.token}")
    if (typeof value === 'string' && value.startsWith('{') && value.endsWith('}')) {
        const referencePath = value.slice(1, -1).split('.');
        return `var(${formatToCssVar(referencePath)})`;
    }
    
    // 2. Handle Object Values (e.g., box shadows)
    if (typeof value === 'object' && value !== null) {
        if (type === 'custom-shadow' || value.shadowType) {
            // CSS box-shadow syntax: offset-x offset-y blur-radius spread-radius color
            return `${value.offsetX}px ${value.offsetY}px ${value.radius}px ${value.spread}px ${value.color}`;
        }
        // Fallback for unhandled complex objects
        return `/* Complex object not fully mapped: ${JSON.stringify(value)} */`;
    }
    
    // 3. Handle Primitive values (hex colors, numbers, plain strings)
    if (type === 'dimension' && typeof value === 'number') {
        return value === 0 ? '0' : `${value}px`;
    }

    // 4. Quote font-family values if they contain spaces
    if (type === 'string' && typeof value === 'string' && value.includes(' ') && !value.startsWith("'") && !value.startsWith('"')) {
        // Check if the CSS variable name ends with 'fontfamily' to target font names
        return `'${value}'`;
    }
    
    return value;
}

/**
 * Recursively processes the JSON tokens object.
 */
function processTokens(obj, currentPath = [], cssVariables = { primitives: [], roles: [], others: [] }) {
    for (const [key, value] of Object.entries(obj)) {
        if (value && typeof value === 'object') {
            // A token is identified by having a 'value' property.
            if (value.hasOwnProperty('value')) {
                const tokenPath = [...currentPath, key];
                const cssVarName = formatToCssVar(tokenPath);
                
                // Read type if available to help parse complex objects
                const tokenType = value.type || null; 
                const cssVarValue = resolveValue(value.value, tokenType);
                
                // Add a description comment if one exists in the token
                let comment = '';
                if (value.description) {
                    comment = ` /* ${value.description} */`;
                }
                
                const cssLine = `  ${cssVarName}: ${cssVarValue};${comment}`;
                
                // Categorize variables for a neat output
                const category = tokenPath[0].toLowerCase();
                if (category.includes('primitive')) {
                    cssVariables.primitives.push(cssLine);
                } else if (category.includes('role')) {
                    cssVariables.roles.push(cssLine);
                } else {
                    cssVariables.others.push(cssLine);
                }
            } else {
                // Not a leaf node token; continue traversing down
                processTokens(value, [...currentPath, key], cssVariables);
            }
        }
    }
    return cssVariables;
}

/**
 * Main function to generate the CSS file.
 */
function generateCSS() {
    try {
        console.log(`Reading tokens from: ${TOKENS_FILE}`);
        const tokensData = fs.readFileSync(TOKENS_FILE, 'utf8');
        const tokens = JSON.parse(tokensData);
        
        console.log('Processing tokens...');
        const cssVariables = processTokens(tokens);
        
        // Build the CSS Output string
        let cssOutput = `/* 
 * Design System Theme Variables
 * Auto-generated from design-tokens.tokens.json 
 */\n\n:root {\n`;
        
        cssOutput += `  /* ==========================================\n`;
        cssOutput += `     PRIMITIVE COLORS (Foundation)\n`;
        cssOutput += `     WARNING: Do not apply these directly to UI elements.\n`;
        cssOutput += `     ========================================== */\n`;
        cssOutput += cssVariables.primitives.join('\n') + '\n\n';
        
        cssOutput += `  /* ==========================================\n`;
        cssOutput += `     COLOR ROLES (Semantic UI Colors)\n`;
        cssOutput += `     Safe to apply directly on UI elements.\n`;
        cssOutput += `     ========================================== */\n`;
        cssOutput += cssVariables.roles.join('\n') + '\n\n';
        
        if (cssVariables.others.length > 0) {
            cssOutput += `  /* ==========================================\n`;
            cssOutput += `     OTHER VARIABLES (Effects, Shadows, etc.)\n`;
            cssOutput += `     ========================================== */\n`;
            cssOutput += cssVariables.others.join('\n') + '\n';
        }
        
        cssOutput += `}\n`;
        
        // Write the resulting CSS string to the output file
        fs.writeFileSync(OUTPUT_FILE, cssOutput);
        console.log(`\u2705 Successfully generated CSS at: ${OUTPUT_FILE}`);
        
    } catch (error) {
        console.error('\u274C Error generating CSS:', error.message);
    }
}

// Execute the generator
generateCSS();
