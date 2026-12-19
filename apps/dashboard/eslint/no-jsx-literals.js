/** Flags user-facing string literals in JSX text and in aria-label, title, placeholder, and alt. */

const ATTRS = new Set(["aria-label", "title", "placeholder", "alt"]);

function attrName(node) {
  if (!node?.name) return "";
  if (node.name.type === "JSXIdentifier") return node.name.name;
  return "";
}

function hasLetters(value) {
  return typeof value === "string" && /[A-Za-z]/.test(value);
}

function reportLiteral(context, node, value) {
  if (!hasLetters(value)) return;
  context.report({
    node,
    message: "User-facing copy belongs in src/l10n/en.json. Call t() instead of a string literal.",
  });
}

function walkExpression(context, node) {
  if (!node) return;
  if (node.type === "Literal") {
    reportLiteral(context, node, node.value);
    return;
  }
  if (node.type === "TemplateLiteral") {
    for (const quasi of node.quasis) reportLiteral(context, quasi, quasi.value.cooked);
    return;
  }
  if (node.type === "ConditionalExpression") {
    walkExpression(context, node.consequent);
    walkExpression(context, node.alternate);
    return;
  }
  if (node.type === "LogicalExpression" || node.type === "BinaryExpression") {
    walkExpression(context, node.left);
    walkExpression(context, node.right);
    return;
  }
  if (
    node.type === "ParenthesizedExpression" ||
    node.type === "ChainExpression" ||
    node.type === "TSAsExpression" ||
    node.type === "TSSatisfiesExpression" ||
    node.type === "TSNonNullExpression"
  ) {
    walkExpression(context, node.expression);
  }
}

const rule = {
  meta: {
    type: "problem",
    docs: { description: "Disallow user-facing string literals in JSX" },
    schema: [],
    messages: {},
  },
  create(context) {
    return {
      JSXText(node) {
        reportLiteral(context, node, node.value);
      },
      JSXAttribute(node) {
        const name = attrName(node);
        if (!ATTRS.has(name)) return;
        const value = node.value;
        if (!value) return;
        if (value.type === "Literal") reportLiteral(context, value, value.value);
        else if (value.type === "JSXExpressionContainer") walkExpression(context, value.expression);
      },
      JSXExpressionContainer(node) {
        if (node.parent?.type !== "JSXElement" && node.parent?.type !== "JSXFragment") return;
        walkExpression(context, node.expression);
      },
    };
  },
};

export default {
  rules: { "no-jsx-literals": rule },
};
