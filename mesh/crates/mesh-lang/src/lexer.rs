use mesh_core::{Diagnostic, Span};

#[derive(Debug, Clone, PartialEq)]
pub enum TokenKind {
    // Keywords
    KwModule,
    KwUse,
    KwCapability,
    KwRecord,
    KwFn,
    KwLet,
    KwIf,
    KwElse,
    KwStream,
    KwOn,
    KwEmit,
    KwWidget,
    KwState,
    KwView,
    KwReturn,
    KwTrue,
    KwFalse,
    KwSome,
    KwNone,

    // Identifiers & Literals
    Ident(String),
    IntLit(i64),
    FloatLit(f64),
    StringLit(String),

    // Operators & Punctuation
    Arrow,     // ->
    EqEq,      // ==
    NotEq,     // !=
    Le,        // <=
    Ge,        // >=
    AndAnd,    // &&
    OrOr,      // ||
    Plus,      // +
    Minus,     // -
    Star,      // *
    Slash,     // /
    Percent,   // %
    Bang,      // !
    Eq,        // =
    Colon,     // :
    Comma,     // ,
    Dot,       // .
    Semicolon, // ;
    LParen,    // (
    RParen,    // )
    LBrace,    // {
    RBrace,    // }
    LBracket,  // [
    RBracket,  // ]
    Lt,        // <
    Gt,        // >

    Eof,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Token {
    pub kind: TokenKind,
    pub span: Span,
}

pub fn tokenize(source: &str, file: &str) -> Result<Vec<Token>, Vec<Diagnostic>> {
    let mut lexer = Lexer::new(source, file);
    lexer.lex_all()
}

struct Lexer<'a> {
    src: &'a str,
    bytes: &'a [u8],
    file: &'a str,
    pos: usize,
    line: u32,
    col: u32,
    tokens: Vec<Token>,
    errors: Vec<Diagnostic>,
}

impl<'a> Lexer<'a> {
    fn new(src: &'a str, file: &'a str) -> Self {
        Self {
            src,
            bytes: src.as_bytes(),
            file,
            pos: 0,
            line: 1,
            col: 1,
            tokens: Vec::new(),
            errors: Vec::new(),
        }
    }

    fn peek(&self) -> Option<u8> {
        self.bytes.get(self.pos).copied()
    }

    fn peek_next(&self) -> Option<u8> {
        self.bytes.get(self.pos + 1).copied()
    }

    fn bump_byte(&mut self) -> Option<u8> {
        let b = self.peek()?;
        self.pos += 1;
        if b == b'\n' {
            self.line += 1;
            self.col = 1;
        } else {
            self.col += 1;
        }
        Some(b)
    }

    fn bump_char(&mut self) -> Option<char> {
        let rest = &self.src[self.pos..];
        let ch = rest.chars().next()?;
        let len = ch.len_utf8();
        self.pos += len;
        if ch == '\n' {
            self.line += 1;
            self.col = 1;
        } else {
            self.col += 1;
        }
        Some(ch)
    }

    fn make_span(&self, start: usize, end: usize, line: u32, col: u32) -> Span {
        Span::new(self.file, start, end, line, col)
    }

    fn lex_all(&mut self) -> Result<Vec<Token>, Vec<Diagnostic>> {
        while let Some(b) = self.peek() {
            // Whitespace
            if matches!(b, b' ' | b'\t' | b'\r' | b'\n') {
                self.bump_byte();
                continue;
            }

            // Line comments //
            if b == b'/' && self.peek_next() == Some(b'/') {
                while let Some(c) = self.peek() {
                    if c == b'\n' {
                        break;
                    }
                    self.bump_char();
                }
                continue;
            }

            // Block comments /* ... */ (supports nesting)
            if b == b'/' && self.peek_next() == Some(b'*') {
                let start = self.pos;
                let line = self.line;
                let col = self.col;
                self.bump_byte();
                self.bump_byte();
                let mut depth = 1usize;
                while depth > 0 {
                    match (self.peek(), self.peek_next()) {
                        (None, _) => {
                            let span = self.make_span(start, self.pos, line, col);
                            self.errors.push(
                                Diagnostic::error("E1001", "unterminated block comment", span)
                                    .with_hint("add closing `*/`"),
                            );
                            break;
                        }
                        (Some(b'/'), Some(b'*')) => {
                            self.bump_byte();
                            self.bump_byte();
                            depth += 1;
                        }
                        (Some(b'*'), Some(b'/')) => {
                            self.bump_byte();
                            self.bump_byte();
                            depth -= 1;
                        }
                        _ => {
                            self.bump_char();
                        }
                    }
                }
                continue;
            }

            let start = self.pos;
            let line = self.line;
            let col = self.col;

            // String literal
            if b == b'"' {
                self.lex_string(start, line, col);
                continue;
            }

            // Number literal
            if b.is_ascii_digit() {
                self.lex_number(start, line, col);
                continue;
            }

            // Identifier / keyword
            if is_ident_start(b) {
                self.lex_ident(start, line, col);
                continue;
            }

            // Two-char operators
            if let Some(b2) = self.peek_next() {
                let two = match (b, b2) {
                    (b'-', b'>') => Some(TokenKind::Arrow),
                    (b'=', b'=') => Some(TokenKind::EqEq),
                    (b'!', b'=') => Some(TokenKind::NotEq),
                    (b'<', b'=') => Some(TokenKind::Le),
                    (b'>', b'=') => Some(TokenKind::Ge),
                    (b'&', b'&') => Some(TokenKind::AndAnd),
                    (b'|', b'|') => Some(TokenKind::OrOr),
                    _ => None,
                };
                if let Some(kind) = two {
                    self.bump_byte();
                    self.bump_byte();
                    let span = self.make_span(start, self.pos, line, col);
                    self.tokens.push(Token { kind, span });
                    continue;
                }
            }

            // Single-char operators & punctuation
            let one = match b {
                b'+' => Some(TokenKind::Plus),
                b'-' => Some(TokenKind::Minus),
                b'*' => Some(TokenKind::Star),
                b'/' => Some(TokenKind::Slash),
                b'%' => Some(TokenKind::Percent),
                b'!' => Some(TokenKind::Bang),
                b'=' => Some(TokenKind::Eq),
                b':' => Some(TokenKind::Colon),
                b',' => Some(TokenKind::Comma),
                b'.' => Some(TokenKind::Dot),
                b';' => Some(TokenKind::Semicolon),
                b'(' => Some(TokenKind::LParen),
                b')' => Some(TokenKind::RParen),
                b'{' => Some(TokenKind::LBrace),
                b'}' => Some(TokenKind::RBrace),
                b'[' => Some(TokenKind::LBracket),
                b']' => Some(TokenKind::RBracket),
                b'<' => Some(TokenKind::Lt),
                b'>' => Some(TokenKind::Gt),
                _ => None,
            };

            if let Some(kind) = one {
                self.bump_byte();
                let span = self.make_span(start, self.pos, line, col);
                self.tokens.push(Token { kind, span });
            } else {
                let ch = self.bump_char().unwrap_or('\u{FFFD}');
                let span = self.make_span(start, self.pos, line, col);
                self.errors.push(Diagnostic::error(
                    "E1002",
                    format!("unexpected character `{ch}`"),
                    span,
                ));
            }
        }

        let eof_span = self.make_span(self.pos, self.pos, self.line, self.col);
        self.tokens.push(Token {
            kind: TokenKind::Eof,
            span: eof_span,
        });

        if self.errors.is_empty() {
            Ok(std::mem::take(&mut self.tokens))
        } else {
            Err(std::mem::take(&mut self.errors))
        }
    }

    fn lex_string(&mut self, start: usize, line: u32, col: u32) {
        self.bump_byte(); // opening '"'
        let mut value = String::new();
        loop {
            match self.peek() {
                None | Some(b'\n') => {
                    let span = self.make_span(start, self.pos, line, col);
                    self.errors.push(
                        Diagnostic::error("E1003", "unterminated string literal", span)
                            .with_hint("close the string literal with `\"`"),
                    );
                    return;
                }
                Some(b'"') => {
                    self.bump_byte();
                    let span = self.make_span(start, self.pos, line, col);
                    self.tokens.push(Token {
                        kind: TokenKind::StringLit(value),
                        span,
                    });
                    return;
                }
                Some(b'\\') => {
                    let esc_start = self.pos;
                    let esc_line = self.line;
                    let esc_col = self.col;
                    self.bump_byte();
                    let Some(esc) = self.bump_char() else {
                        let span = self.make_span(start, self.pos, line, col);
                        self.errors.push(Diagnostic::error(
                            "E1003",
                            "unterminated escape in string literal",
                            span,
                        ));
                        return;
                    };
                    match esc {
                        '"' => value.push('"'),
                        '\\' => value.push('\\'),
                        'n' => value.push('\n'),
                        'r' => value.push('\r'),
                        't' => value.push('\t'),
                        '0' => value.push('\0'),
                        'u' => {
                            if self.peek() == Some(b'{') {
                                self.bump_byte();
                                let mut hex = String::new();
                                while let Some(b) = self.peek() {
                                    if b == b'}' || b == b'\n' {
                                        break;
                                    }
                                    if let Some(ch) = self.bump_char() {
                                        hex.push(ch);
                                    }
                                }
                                if self.peek() != Some(b'}') {
                                    let span =
                                        self.make_span(esc_start, self.pos, esc_line, esc_col);
                                    self.errors.push(Diagnostic::error(
                                        "E1004",
                                        "unterminated `\\u{...}` unicode escape",
                                        span,
                                    ));
                                    return;
                                }
                                self.bump_byte();
                                match u32::from_str_radix(&hex, 16).ok().and_then(char::from_u32) {
                                    Some(ch) => value.push(ch),
                                    None => {
                                        let span =
                                            self.make_span(esc_start, self.pos, esc_line, esc_col);
                                        self.errors.push(Diagnostic::error(
                                            "E1004",
                                            format!("invalid unicode escape `\\u{{{hex}}}`"),
                                            span,
                                        ));
                                    }
                                }
                            } else {
                                let span = self.make_span(esc_start, self.pos, esc_line, esc_col);
                                self.errors.push(Diagnostic::error(
                                    "E1004",
                                    "expected `\\u{...}` unicode escape",
                                    span,
                                ));
                            }
                        }
                        other => {
                            let span = self.make_span(esc_start, self.pos, esc_line, esc_col);
                            self.errors.push(Diagnostic::error(
                                "E1004",
                                format!("unknown escape sequence `\\{other}`"),
                                span,
                            ));
                        }
                    }
                }
                _ => {
                    if let Some(ch) = self.bump_char() {
                        value.push(ch);
                    }
                }
            }
        }
    }

    fn lex_number(&mut self, start: usize, line: u32, col: u32) {
        while matches!(self.peek(), Some(b'0'..=b'9' | b'_')) {
            self.bump_byte();
        }
        let mut is_float = false;
        if self.peek() == Some(b'.') && matches!(self.peek_next(), Some(b'0'..=b'9')) {
            is_float = true;
            self.bump_byte(); // '.'
            while matches!(self.peek(), Some(b'0'..=b'9' | b'_')) {
                self.bump_byte();
            }
        }
        let raw: String = self.src[start..self.pos]
            .chars()
            .filter(|&c| c != '_')
            .collect();
        let span = self.make_span(start, self.pos, line, col);
        if is_float {
            match raw.parse::<f64>() {
                Ok(v) if v.is_finite() => {
                    self.tokens.push(Token {
                        kind: TokenKind::FloatLit(v),
                        span,
                    });
                }
                _ => {
                    self.errors.push(Diagnostic::error(
                        "E1005",
                        format!("invalid float literal `{raw}`"),
                        span,
                    ));
                }
            }
        } else {
            match raw.parse::<i64>() {
                Ok(v) => {
                    self.tokens.push(Token {
                        kind: TokenKind::IntLit(v),
                        span,
                    });
                }
                Err(_) => {
                    self.errors.push(Diagnostic::error(
                        "E1005",
                        format!("integer literal `{raw}` overflows 64-bit signed integer"),
                        span,
                    ));
                }
            }
        }
    }

    fn lex_ident(&mut self, start: usize, line: u32, col: u32) {
        while matches!(self.peek(), Some(b) if is_ident_continue(b)) {
            self.bump_byte();
        }
        let text = &self.src[start..self.pos];
        let span = self.make_span(start, self.pos, line, col);
        let kind = match text {
            "module" => TokenKind::KwModule,
            "use" => TokenKind::KwUse,
            "capability" => TokenKind::KwCapability,
            "record" => TokenKind::KwRecord,
            "fn" => TokenKind::KwFn,
            "let" => TokenKind::KwLet,
            "if" => TokenKind::KwIf,
            "else" => TokenKind::KwElse,
            "stream" => TokenKind::KwStream,
            "on" => TokenKind::KwOn,
            "emit" => TokenKind::KwEmit,
            "widget" => TokenKind::KwWidget,
            "state" => TokenKind::KwState,
            "view" => TokenKind::KwView,
            "return" => TokenKind::KwReturn,
            "true" => TokenKind::KwTrue,
            "false" => TokenKind::KwFalse,
            "Some" => TokenKind::KwSome,
            "None" => TokenKind::KwNone,
            _ => TokenKind::Ident(text.to_string()),
        };
        self.tokens.push(Token { kind, span });
    }
}

fn is_ident_start(b: u8) -> bool {
    b.is_ascii_alphabetic() || b == b'_'
}

fn is_ident_continue(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}
