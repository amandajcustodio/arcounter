/*
 * Envio do link de acesso por e-mail. Usa uma conta comum: por padrão, um Gmail com "senha de app".
 *   EMAIL_USUARIO, EMAIL_SENHA e, se não for Gmail, EMAIL_SERVIDOR (porta 465)
 * Sem essas variáveis não há envio, e o sistema mostra o link para ser copiado.
 */
const nodemailer = require('nodemailer');

const escapar = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function montarConvite({ nome, email, link }) {
  return {
    to: { name: nome, address: email },
    subject: 'Seu acesso ao ARCounter',
    text: `Olá, ${nome}.\n\nAbra este link para criar sua senha no ARCounter:\n${link}\n\nEle vale por 7 dias e uma única vez. Depois da senha, o sistema pede para ligar um app de autenticação no celular.\n\nSe você não esperava este e-mail, ignore.`,
    html: `<p>Olá, ${escapar(nome)}.</p><p><a href="${escapar(link)}">Criar minha senha no ARCounter</a></p><p>O link vale por 7 dias e uma única vez. Depois da senha, o sistema pede para ligar um app de autenticação no celular.</p><p>Se você não esperava este e-mail, ignore.</p>`,
  };
}

/** Devolve a função que envia, ou null quando o envio não está configurado. */
function criarEnvio({ EMAIL_USUARIO, EMAIL_SENHA, EMAIL_SERVIDOR = 'smtp.gmail.com' } = process.env) {
  if (!EMAIL_USUARIO || !EMAIL_SENHA) return null;
  const transporte = nodemailer.createTransport({
    host: EMAIL_SERVIDOR, port: 465, secure: true, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
    // O Google mostra a senha de app em grupos separados por espaço.
    auth: { user: EMAIL_USUARIO, pass: EMAIL_SENHA.replace(/\s/g, '') },
  });
  return (convite) => transporte.sendMail({ from: { name: 'ARCounter', address: EMAIL_USUARIO }, ...montarConvite(convite) });
}

module.exports = { criarEnvio, montarConvite };
