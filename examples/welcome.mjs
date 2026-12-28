/**
 * Runnable example: simple welcome email using typography components.
 *
 * Run after building:
 *   npm run build
 *   node examples/welcome.mjs
 */
import typography from '../dist/index.es.js';

const { titleComponent, paragraphComponent, buttonComponent, linkComponent } = typography;

const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Welcome</title></head>
<body style="font-family:system-ui,sans-serif;max-width:600px;margin:40px auto;padding:0 20px">
  ${titleComponent({ content: 'Welcome aboard!' })}
  ${paragraphComponent({
    content: 'Thanks for signing up. You can start using the product right away.',
  })}
  ${buttonComponent({
    content: 'Go to dashboard',
    href: 'https://example.com/dashboard',
  })}
  ${paragraphComponent({
    content: `Questions? ${linkComponent({
      href: 'https://example.com/help',
      content: 'Contact support',
    })}.`,
  })}
</body>
</html>
`;

console.log(html);
