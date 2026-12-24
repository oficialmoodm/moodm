use mesh_core::{Diagnostic, Span};

use crate::ast::*;
use crate::lexer::{Token, TokenKind};

const MAX_PARSE_DEPTH: usize = 300;

type ParseResult<T> = Result<T, Box<Diagnostic>>;

pub fn parse(tokens: &[Token], file: &str) -> Result<ModuleAst, Vec<Diagnostic>> {
    let mut parser = Parser::new(tokens, file);
    parser.parse_module()
}

struct Parser<'a> {
    tokens: &'a [Token],
    pos: usize,
    file: &'a str,
    eof_fallback: Token,
    errors: Vec<Diagnostic>,
}

impl<'a> Parser<'a> {
    fn new(tokens: &'a [Token], file: &'a str) -> Self {
        let eof_span = tokens
            .last()
            .map(|t| Span::new(file, t.span.end, t.span.end, t.span.line, t.span.col))
            .unwrap_or_else(|| Span::synthetic(file));
        Self {
            tokens,
            pos: 0,
            file,
            eof_fallback: Token {
                kind: TokenKind::Eof,
                span: eof_span,
            },
            errors: Vec::new(),
        }
    }

    fn check_depth(&self, depth: usize, span: &Span) -> ParseResult<()> {
        if depth >= MAX_PARSE_DEPTH {
            return Err(Box::new(Diagnostic::error(
                "E1108",
                format!("maximum nesting depth ({MAX_PARSE_DEPTH}) exceeded"),
                span.clone(),
            )));
        }
        Ok(())
    }

    fn current(&self) -> &Token {
        self.tokens.get(self.pos).unwrap_or(&self.eof_fallback)
    }

    fn peek_kind(&self) -> &TokenKind {
        &self.current().kind
    }

    fn peek_next_kind(&self) -> Option<&TokenKind> {
        self.tokens.get(self.pos + 1).map(|t| &t.kind)
    }

    fn at_eof(&self) -> bool {
        self.pos >= self.tokens.len() || matches!(self.peek_kind(), TokenKind::Eof)
    }

    fn bump(&mut self) -> Token {
        let tok = self.current().clone();
        if self.pos < self.tokens.len() && !matches!(tok.kind, TokenKind::Eof) {
            self.pos += 1;
        }
        tok
    }

    fn eat(&mut self, expected: &TokenKind) -> bool {
        if self.peek_kind() == expected {
            self.bump();
            true
        } else {
            false
        }
    }

    fn expect(&mut self, expected: &TokenKind, label: &str) -> ParseResult<Token> {
        if self.peek_kind() == expected {
            Ok(self.bump())
        } else {
            let tok = self.current();
            Err(Box::new(Diagnostic::error(
                "E1101",
                format!("expected {label}, found `{}`", token_label(&tok.kind)),
                tok.span.clone(),
            )))
        }
    }

    fn expect_with_anchor(
        &mut self,
        expected: &TokenKind,
        label: &str,
        anchor: &Span,
    ) -> ParseResult<Token> {
        if self.peek_kind() == expected {
            Ok(self.bump())
        } else {
            let tok = self.current();
            let span = if tok.span.line != anchor.line
                || matches!(tok.kind, TokenKind::RBrace | TokenKind::Eof)
            {
                anchor.clone()
            } else {
                tok.span.clone()
            };
            Err(Box::new(Diagnostic::error(
                "E1101",
                format!("expected {label}, found `{}`", token_label(&tok.kind)),
                span,
            )))
        }
    }

    fn expect_ident(&mut self, label: &str) -> ParseResult<(String, Span)> {
        match self.peek_kind().clone() {
            TokenKind::Ident(name) => {
                let tok = self.bump();
                Ok((name, tok.span))
            }
            _ => {
                let tok = self.current();
                Err(Box::new(Diagnostic::error(
                    "E1101",
                    format!("expected {label}, found `{}`", token_label(&tok.kind)),
                    tok.span.clone(),
                )))
            }
        }
    }

    fn keyword_ident_str(kind: &TokenKind) -> Option<&'static str> {
        match kind {
            TokenKind::KwModule => Some("module"),
            TokenKind::KwUse => Some("use"),
            TokenKind::KwCapability => Some("capability"),
            TokenKind::KwRecord => Some("record"),
            TokenKind::KwFn => Some("fn"),
            TokenKind::KwLet => Some("let"),
            TokenKind::KwIf => Some("if"),
            TokenKind::KwElse => Some("else"),
            TokenKind::KwStream => Some("stream"),
            TokenKind::KwOn => Some("on"),
            TokenKind::KwEmit => Some("emit"),
            TokenKind::KwWidget => Some("widget"),
            TokenKind::KwState => Some("state"),
            TokenKind::KwView => Some("view"),
            TokenKind::KwReturn => Some("return"),
            TokenKind::KwTrue => Some("true"),
            TokenKind::KwFalse => Some("false"),
            TokenKind::KwSome => Some("Some"),
            TokenKind::KwNone => Some("None"),
            _ => None,
        }
    }

    /// Accepts an identifier or contextual keyword when used as a path segment or member name.
    fn expect_name_or_kw(&mut self, label: &str) -> ParseResult<(String, Span)> {
        match self.peek_kind().clone() {
            TokenKind::Ident(name) => {
                let tok = self.bump();
                Ok((name, tok.span))
            }
            other => {
                if let Some(kw) = Self::keyword_ident_str(&other) {
                    let tok = self.bump();
                    Ok((kw.to_string(), tok.span))
                } else {
                    let tok = self.current();
                    Err(Box::new(Diagnostic::error(
                        "E1101",
                        format!("expected {label}, found `{}`", token_label(&tok.kind)),
                        tok.span.clone(),
                    )))
                }
            }
        }
    }

    fn expect_path_first(&mut self, label: &str) -> ParseResult<(String, Span)> {
        match self.peek_kind().clone() {
            TokenKind::Ident(name) => {
                let tok = self.bump();
                Ok((name, tok.span))
            }
            other => {
                let is_contextual_non_top = matches!(
                    other,
                    TokenKind::KwState
                        | TokenKind::KwView
                        | TokenKind::KwEmit
                        | TokenKind::KwReturn
                );
                let followed_by_dot_or_paren = matches!(
                    self.peek_next_kind(),
                    Some(TokenKind::Dot | TokenKind::LParen)
                );
                if Self::keyword_ident_str(&other).is_some()
                    && (is_contextual_non_top || followed_by_dot_or_paren)
                {
                    let kw = Self::keyword_ident_str(&other).unwrap();
                    let tok = self.bump();
                    Ok((kw.to_string(), tok.span))
                } else {
                    let tok = self.current();
                    Err(Box::new(Diagnostic::error(
                        "E1101",
                        format!("expected {label}, found `{}`", token_label(&tok.kind)),
                        tok.span.clone(),
                    )))
                }
            }
        }
    }

    fn synchronize_top_level(&mut self) {
        while !self.at_eof() {
            if matches!(
                self.peek_kind(),
                TokenKind::KwModule
                    | TokenKind::KwUse
                    | TokenKind::KwCapability
                    | TokenKind::KwRecord
                    | TokenKind::KwFn
                    | TokenKind::KwStream
                    | TokenKind::KwOn
                    | TokenKind::KwWidget
            ) {
                break;
            }
            self.bump();
        }
    }

    fn parse_module(&mut self) -> Result<ModuleAst, Vec<Diagnostic>> {
        let mut ast = ModuleAst {
            file: self.file.to_string(),
            module_decl: None,
            uses: Vec::new(),
            capabilities: Vec::new(),
            records: Vec::new(),
            functions: Vec::new(),
            streams: Vec::new(),
            handlers: Vec::new(),
            widgets: Vec::new(),
        };

        while !self.at_eof() {
            let res = match self.peek_kind() {
                TokenKind::KwModule => self.parse_module_decl().map(|d| {
                    if ast.module_decl.is_some() {
                        self.errors.push(Diagnostic::error(
                            "E1102",
                            "duplicate `module` declaration",
                            d.span.clone(),
                        ));
                    } else {
                        ast.module_decl = Some(d);
                    }
                }),
                TokenKind::KwUse => self.parse_use_decl().map(|u| ast.uses.push(u)),
                TokenKind::KwCapability => self
                    .parse_capability_decl()
                    .map(|c| ast.capabilities.push(c)),
                TokenKind::KwRecord => self.parse_record_decl().map(|r| ast.records.push(r)),
                TokenKind::KwFn => self.parse_fn_decl().map(|f| ast.functions.push(f)),
                TokenKind::KwStream => self.parse_stream_decl().map(|s| ast.streams.push(s)),
                TokenKind::KwOn => self.parse_on_decl().map(|h| ast.handlers.push(h)),
                TokenKind::KwWidget => self.parse_widget_decl().map(|w| ast.widgets.push(w)),
                TokenKind::Semicolon => {
                    self.bump();
                    Ok(())
                }
                other => {
                    let tok = self.current().clone();
                    Err(Box::new(
                        Diagnostic::error(
                            "E1103",
                            format!(
                                "unexpected token `{}` at top level",
                                token_label(other)
                            ),
                            tok.span,
                        )
                        .with_hint("expected `module`, `use`, `capability`, `record`, `fn`, `stream`, `on`, or `widget`"),
                    ))
                }
            };

            if let Err(err) = res {
                self.errors.push(*err);
                self.bump();
                self.synchronize_top_level();
            }
        }

        if self.errors.is_empty() {
            Ok(ast)
        } else {
            Err(std::mem::take(&mut self.errors))
        }
    }

    fn parse_dotted_ident(&mut self, label: &str) -> ParseResult<DottedIdent> {
        let (first, first_span) = self.expect_path_first(label)?;
        let mut parts = vec![first];
        let mut span = first_span;
        while self.eat(&TokenKind::Dot) {
            let (part, part_span) = self.expect_name_or_kw("identifier after `.`")?;
            span = span.merge(&part_span);
            parts.push(part);
        }
        Ok(DottedIdent { parts, span })
    }

    fn parse_module_decl(&mut self) -> ParseResult<ModuleDecl> {
        let kw = self.expect(&TokenKind::KwModule, "`module`")?;
        let name = self.parse_dotted_ident("module name")?;
        let span = kw.span.merge(&name.span);
        self.eat(&TokenKind::Semicolon);
        Ok(ModuleDecl { name, span })
    }

    fn parse_use_decl(&mut self) -> ParseResult<UseDecl> {
        let kw = self.expect(&TokenKind::KwUse, "`use`")?;
        let path = self.parse_dotted_ident("module import path")?;
        let span = kw.span.merge(&path.span);
        self.eat(&TokenKind::Semicolon);
        Ok(UseDecl { path, span })
    }

    fn parse_capability_decl(&mut self) -> ParseResult<CapabilityDecl> {
        let kw = self.expect(&TokenKind::KwCapability, "`capability`")?;
        let capability = self.parse_dotted_ident("capability identifier")?;
        let span = kw.span.merge(&capability.span);
        self.eat(&TokenKind::Semicolon);
        Ok(CapabilityDecl { capability, span })
    }

    fn parse_record_decl(&mut self) -> ParseResult<RecordDecl> {
        let kw = self.expect(&TokenKind::KwRecord, "`record`")?;
        let (name, _) = self.expect_ident("record name")?;
        self.expect(&TokenKind::LBrace, "`{`")?;
        let mut fields = Vec::new();
        while !matches!(self.peek_kind(), TokenKind::RBrace | TokenKind::Eof) {
            let (fname, fspan) = self.expect_name_or_kw("field name")?;
            self.expect_with_anchor(&TokenKind::Colon, "`:`", &fspan)?;
            let ty = self.parse_type_expr(0)?;
            let span = fspan.merge(ty.span());
            fields.push(FieldDecl {
                name: fname,
                ty,
                span,
            });
            self.eat(&TokenKind::Comma);
        }
        let end = self.expect(&TokenKind::RBrace, "`}`")?;
        Ok(RecordDecl {
            name,
            fields,
            span: kw.span.merge(&end.span),
        })
    }

    fn parse_fn_decl(&mut self) -> ParseResult<FnDecl> {
        let kw = self.expect(&TokenKind::KwFn, "`fn`")?;
        let (name, _) = self.expect_ident("function name")?;
        self.expect(&TokenKind::LParen, "`(`")?;
        let mut params = Vec::new();
        while !matches!(self.peek_kind(), TokenKind::RParen | TokenKind::Eof) {
            let (pname, pspan) = self.expect_ident("parameter name")?;
            self.expect(&TokenKind::Colon, "`:`")?;
            let ty = self.parse_type_expr(0)?;
            let span = pspan.merge(ty.span());
            params.push(ParamDecl {
                name: pname,
                ty,
                span,
            });
            if !self.eat(&TokenKind::Comma) {
                break;
            }
        }
        self.expect(&TokenKind::RParen, "`)`")?;
        let return_type = if self.eat(&TokenKind::Arrow) {
            Some(self.parse_type_expr(0)?)
        } else {
            None
        };
        let body = *self.parse_block(0)?;
        let span = kw.span.merge(&body.span);
        Ok(FnDecl {
            name,
            params,
            return_type,
            body,
            span,
        })
    }

    fn parse_stream_decl(&mut self) -> ParseResult<StreamDecl> {
        let kw = self.expect(&TokenKind::KwStream, "`stream`")?;
        let (name, _) = self.expect_ident("stream name")?;
        let ty = if self.eat(&TokenKind::Colon) {
            Some(self.parse_type_expr(0)?)
        } else {
            None
        };
        self.expect(&TokenKind::Eq, "`=`")?;
        let init = *self.parse_expr_bp(0, true, 0)?;
        let span = kw.span.merge(init.span());
        self.eat(&TokenKind::Semicolon);
        Ok(StreamDecl {
            name,
            ty,
            init,
            span,
        })
    }

    fn parse_on_decl(&mut self) -> ParseResult<OnDecl> {
        let kw = self.expect(&TokenKind::KwOn, "`on`")?;
        let topic = self.parse_dotted_ident("event topic")?;
        self.expect(&TokenKind::LParen, "`(`")?;
        let (param_name, _) = self.expect_ident("event parameter name")?;
        let param_type = if self.eat(&TokenKind::Colon) {
            Some(self.parse_type_expr(0)?)
        } else {
            None
        };
        self.expect(&TokenKind::RParen, "`)`")?;
        let body = *self.parse_block(0)?;
        let span = kw.span.merge(&body.span);
        Ok(OnDecl {
            topic,
            param_name,
            param_type,
            body,
            span,
        })
    }

    fn parse_widget_decl(&mut self) -> ParseResult<WidgetDecl> {
        let kw = self.expect(&TokenKind::KwWidget, "`widget`")?;
        let (name, _) = self.expect_ident("widget name")?;
        self.expect(&TokenKind::LBrace, "`{`")?;

        let mut props = Vec::new();
        let mut state_fields = Vec::new();
        let mut view = Vec::new();

        while !matches!(self.peek_kind(), TokenKind::RBrace | TokenKind::Eof) {
            match self.peek_kind().clone() {
                TokenKind::KwState => {
                    let kw_tok = self.bump();
                    self.expect_with_anchor(&TokenKind::LBrace, "`{` after `state`", &kw_tok.span)?;
                    while !matches!(self.peek_kind(), TokenKind::RBrace | TokenKind::Eof) {
                        let (fname, fspan) = self.expect_name_or_kw("state field name")?;
                        self.expect_with_anchor(&TokenKind::Colon, "`:`", &fspan)?;
                        let ty = self.parse_type_expr(0)?;
                        let eq_anchor = ty.span().clone();
                        self.expect_with_anchor(&TokenKind::Eq, "`=`", &eq_anchor)?;
                        let default = *self.parse_expr_bp(0, true, 0)?;
                        let span = fspan.merge(default.span());
                        state_fields.push(StateFieldDecl {
                            name: fname,
                            ty,
                            default,
                            span,
                        });
                        self.eat(&TokenKind::Comma);
                    }
                    self.expect(&TokenKind::RBrace, "`}` closing `state`")?;
                    self.eat(&TokenKind::Comma);
                }
                TokenKind::KwView => {
                    let kw_tok = self.bump();
                    self.expect_with_anchor(&TokenKind::LBrace, "`{` after `view`", &kw_tok.span)?;
                    while !matches!(self.peek_kind(), TokenKind::RBrace | TokenKind::Eof) {
                        view.push(self.parse_view_node(0)?);
                        self.eat(&TokenKind::Comma);
                    }
                    self.expect(&TokenKind::RBrace, "`}` closing `view`")?;
                    self.eat(&TokenKind::Comma);
                }
                TokenKind::Ident(prop_name) => {
                    let prop_tok = self.bump();
                    self.expect_with_anchor(
                        &TokenKind::Colon,
                        "`:` after widget property",
                        &prop_tok.span,
                    )?;
                    let value = *self.parse_expr_bp(0, true, 0)?;
                    let span = prop_tok.span.merge(value.span());
                    props.push(WidgetProp {
                        name: prop_name,
                        value,
                        span,
                    });
                    self.eat(&TokenKind::Comma);
                }
                other => {
                    let tok = self.current().clone();
                    return Err(Box::new(Diagnostic::error(
                        "E1104",
                        format!(
                            "unexpected token `{}` inside `widget` body",
                            token_label(&other)
                        ),
                        tok.span,
                    )));
                }
            }
        }

        let end = self.expect(&TokenKind::RBrace, "`}` closing `widget`")?;
        Ok(WidgetDecl {
            name,
            props,
            state_fields,
            view,
            span: kw.span.merge(&end.span),
        })
    }

    fn parse_view_node(&mut self, depth: usize) -> ParseResult<ViewNode> {
        let span_here = self.current().span.clone();
        self.check_depth(depth, &span_here)?;
        let (kind, kspan) = self.expect_ident("view node kind")?;
        self.expect(&TokenKind::LParen, "`(`")?;
        let mut props = Vec::new();
        while !matches!(self.peek_kind(), TokenKind::RParen | TokenKind::Eof) {
            if matches!(self.peek_kind(), TokenKind::Ident(_))
                && matches!(self.peek_next_kind(), Some(TokenKind::Colon))
            {
                let (pname, pspan) = self.expect_ident("property name")?;
                self.bump(); // ':'
                let val = *self.parse_expr_bp(0, true, depth + 1)?;
                let span = pspan.merge(val.span());
                props.push(WidgetProp {
                    name: pname,
                    value: val,
                    span,
                });
            } else {
                let val = *self.parse_expr_bp(0, true, depth + 1)?;
                let span = val.span().clone();
                props.push(WidgetProp {
                    name: format!("arg{}", props.len()),
                    value: val,
                    span,
                });
            }
            if !self.eat(&TokenKind::Comma) {
                break;
            }
        }
        let rparen = self.expect(&TokenKind::RParen, "`)`")?;
        let mut span = kspan.merge(&rparen.span);
        let mut action = None;
        let mut children = Vec::new();

        if matches!(self.peek_kind(), TokenKind::LBrace) {
            if kind == "button" {
                let block = *self.parse_block(depth + 1)?;
                span = span.merge(&block.span);
                action = Some(block);
            } else {
                self.bump(); // '{'
                while !matches!(self.peek_kind(), TokenKind::RBrace | TokenKind::Eof) {
                    children.push(self.parse_view_node(depth + 1)?);
                    self.eat(&TokenKind::Comma);
                }
                let end = self.expect(&TokenKind::RBrace, "`}`")?;
                span = span.merge(&end.span);
            }
        }

        Ok(ViewNode {
            kind,
            props,
            action,
            children,
            span,
        })
    }

    fn parse_type_expr(&mut self, depth: usize) -> ParseResult<TypeExpr> {
        let span_here = self.current().span.clone();
        self.check_depth(depth, &span_here)?;
        match self.peek_kind().clone() {
            TokenKind::LParen => {
                let lp = self.bump();
                let rp = self.expect(&TokenKind::RParen, "`)` in Unit type")?;
                Ok(TypeExpr::Unit(lp.span.merge(&rp.span)))
            }
            TokenKind::KwFn => {
                let kw = self.bump();
                self.expect(&TokenKind::LParen, "`(`")?;
                let mut params = Vec::new();
                while !matches!(self.peek_kind(), TokenKind::RParen | TokenKind::Eof) {
                    params.push(self.parse_type_expr(depth + 1)?);
                    if !self.eat(&TokenKind::Comma) {
                        break;
                    }
                }
                let rp = self.expect(&TokenKind::RParen, "`)`")?;
                let ret = if self.eat(&TokenKind::Arrow) {
                    self.parse_type_expr(depth + 1)?
                } else {
                    TypeExpr::Unit(rp.span.clone())
                };
                let span = kw.span.merge(ret.span());
                Ok(TypeExpr::Fn {
                    params,
                    ret: Box::new(ret),
                    span,
                })
            }
            TokenKind::Ident(first) => {
                let first_tok = self.bump();
                let mut path = vec![first];
                let mut span = first_tok.span;
                while self.eat(&TokenKind::Dot) {
                    let (part, pspan) = self.expect_name_or_kw("type name after `.`")?;
                    span = span.merge(&pspan);
                    path.push(part);
                }
                let mut generics = Vec::new();
                if self.eat(&TokenKind::Lt) {
                    while !matches!(self.peek_kind(), TokenKind::Gt | TokenKind::Eof) {
                        generics.push(self.parse_type_expr(depth + 1)?);
                        if !self.eat(&TokenKind::Comma) {
                            break;
                        }
                    }
                    let gt = self.expect(&TokenKind::Gt, "`>`")?;
                    span = span.merge(&gt.span);
                }
                Ok(TypeExpr::Named {
                    path,
                    generics,
                    span,
                })
            }
            other => {
                let tok = self.current().clone();
                Err(Box::new(Diagnostic::error(
                    "E1105",
                    format!("expected type expression, found `{}`", token_label(&other)),
                    tok.span,
                )))
            }
        }
    }

    fn parse_block(&mut self, depth: usize) -> ParseResult<Box<Block>> {
        let lb = self.expect(&TokenKind::LBrace, "`{`")?;
        self.check_depth(depth, &lb.span)?;
        let initial = ParseFrame::Block {
            lb_span: lb.span,
            stmts: Vec::new(),
            tail: None,
            depth,
            state: BlockWait::NextStmt,
        };
        match self.run_parse_driver(initial)? {
            ParsedValue::Block(blk) => Ok(blk),
            ParsedValue::Expr(_) => unreachable!("block frame must yield Block"),
        }
    }

    fn parse_expr_bp(
        &mut self,
        min_bp: u8,
        allow_struct_lit: bool,
        depth: usize,
    ) -> ParseResult<Box<Expr>> {
        let initial = ParseFrame::Expr {
            min_bp,
            allow_struct_lit,
            depth,
            state: ExprWait::Start,
        };
        match self.run_parse_driver(initial)? {
            ParsedValue::Expr(expr) => Ok(expr),
            ParsedValue::Block(_) => unreachable!("expr frame must yield Expr"),
        }
    }

    fn run_parse_driver(&mut self, initial: ParseFrame) -> ParseResult<ParsedValue> {
        let mut frames = vec![initial];
        let mut pending: Option<ParsedValue> = None;

        'driver: while let Some(frame) = frames.pop() {
            match (frame, pending.take()) {
                (
                    ParseFrame::Block {
                        lb_span,
                        mut stmts,
                        mut tail,
                        depth,
                        state,
                    },
                    val,
                ) => {
                    match state {
                        BlockWait::NextStmt => {}
                        BlockWait::AfterLet { kw_span, name, ty } => {
                            let Some(ParsedValue::Expr(value)) = val else {
                                unreachable!("AfterLet expects Expr");
                            };
                            let span = kw_span.merge(value.span());
                            self.eat(&TokenKind::Semicolon);
                            stmts.push(Stmt::Let {
                                name,
                                ty,
                                value: *value,
                                span,
                            });
                        }
                        BlockWait::AfterReturn { kw_span } => {
                            let Some(ParsedValue::Expr(value)) = val else {
                                unreachable!("AfterReturn expects Expr");
                            };
                            let span = kw_span.merge(value.span());
                            self.eat(&TokenKind::Semicolon);
                            stmts.push(Stmt::Return {
                                value: Some(*value),
                                span,
                            });
                        }
                        BlockWait::AfterEmit { kw_span, topic } => {
                            let Some(ParsedValue::Expr(payload)) = val else {
                                unreachable!("AfterEmit expects Expr");
                            };
                            let rp =
                                self.expect(&TokenKind::RParen, "`)` after payload in `emit`")?;
                            self.eat(&TokenKind::Semicolon);
                            stmts.push(Stmt::Emit {
                                topic,
                                payload: *payload,
                                span: kw_span.merge(&rp.span),
                            });
                        }
                        BlockWait::AfterIf => {
                            let Some(ParsedValue::Expr(if_expr)) = val else {
                                unreachable!("AfterIf expects Expr");
                            };
                            self.eat(&TokenKind::Semicolon);
                            if matches!(self.peek_kind(), TokenKind::RBrace) {
                                tail = Some(if_expr);
                            } else if let Expr::If {
                                cond,
                                then_block,
                                else_block,
                                span,
                            } = *if_expr
                            {
                                stmts.push(Stmt::If {
                                    cond,
                                    then_block,
                                    else_block,
                                    span,
                                });
                            }
                        }
                        BlockWait::AfterExprLhs => {
                            let Some(ParsedValue::Expr(expr)) = val else {
                                unreachable!("AfterExprLhs expects Expr");
                            };
                            if self.eat(&TokenKind::Eq) {
                                frames.push(ParseFrame::Block {
                                    lb_span,
                                    stmts,
                                    tail,
                                    depth,
                                    state: BlockWait::AfterAssignRhs { lhs: expr },
                                });
                                frames.push(ParseFrame::Expr {
                                    min_bp: 0,
                                    allow_struct_lit: true,
                                    depth: depth + 1,
                                    state: ExprWait::Start,
                                });
                                continue;
                            }
                            let had_semi = self.eat(&TokenKind::Semicolon);
                            if !had_semi && matches!(self.peek_kind(), TokenKind::RBrace) {
                                tail = Some(expr);
                            } else {
                                stmts.push(Stmt::Expr(*expr));
                            }
                        }
                        BlockWait::AfterAssignRhs { lhs } => {
                            let Some(ParsedValue::Expr(rhs)) = val else {
                                unreachable!("AfterAssignRhs expects Expr");
                            };
                            let stmt = self.build_assign_stmt(*lhs, *rhs)?;
                            stmts.push(stmt);
                        }
                    }

                    while self.eat(&TokenKind::Semicolon) {}

                    if matches!(self.peek_kind(), TokenKind::RBrace | TokenKind::Eof) {
                        let rb = self.expect(&TokenKind::RBrace, "`}`")?;
                        pending = Some(ParsedValue::Block(Box::new(Block {
                            stmts,
                            tail,
                            span: lb_span.merge(&rb.span),
                        })));
                        continue;
                    }

                    match self.peek_kind() {
                        TokenKind::KwLet => {
                            let kw = self.expect(&TokenKind::KwLet, "`let`")?;
                            let (name, _) = self.expect_ident("variable name")?;
                            let ty = if self.eat(&TokenKind::Colon) {
                                Some(self.parse_type_expr(depth + 1)?)
                            } else {
                                None
                            };
                            self.expect(&TokenKind::Eq, "`=`")?;
                            frames.push(ParseFrame::Block {
                                lb_span,
                                stmts,
                                tail,
                                depth,
                                state: BlockWait::AfterLet {
                                    kw_span: kw.span,
                                    name,
                                    ty,
                                },
                            });
                            frames.push(ParseFrame::Expr {
                                min_bp: 0,
                                allow_struct_lit: true,
                                depth: depth + 1,
                                state: ExprWait::Start,
                            });
                        }
                        TokenKind::KwReturn => {
                            let kw = self.expect(&TokenKind::KwReturn, "`return`")?;
                            if matches!(
                                self.peek_kind(),
                                TokenKind::RBrace | TokenKind::Semicolon | TokenKind::Eof
                            ) {
                                self.eat(&TokenKind::Semicolon);
                                stmts.push(Stmt::Return {
                                    value: None,
                                    span: kw.span,
                                });
                                frames.push(ParseFrame::Block {
                                    lb_span,
                                    stmts,
                                    tail,
                                    depth,
                                    state: BlockWait::NextStmt,
                                });
                            } else {
                                frames.push(ParseFrame::Block {
                                    lb_span,
                                    stmts,
                                    tail,
                                    depth,
                                    state: BlockWait::AfterReturn { kw_span: kw.span },
                                });
                                frames.push(ParseFrame::Expr {
                                    min_bp: 0,
                                    allow_struct_lit: true,
                                    depth: depth + 1,
                                    state: ExprWait::Start,
                                });
                            }
                        }
                        TokenKind::KwEmit => {
                            let kw = self.expect(&TokenKind::KwEmit, "`emit`")?;
                            let topic = self.parse_dotted_ident("event topic")?;
                            self.expect(&TokenKind::LParen, "`(` after topic in `emit`")?;
                            frames.push(ParseFrame::Block {
                                lb_span,
                                stmts,
                                tail,
                                depth,
                                state: BlockWait::AfterEmit {
                                    kw_span: kw.span,
                                    topic,
                                },
                            });
                            frames.push(ParseFrame::Expr {
                                min_bp: 0,
                                allow_struct_lit: true,
                                depth: depth + 1,
                                state: ExprWait::Start,
                            });
                        }
                        TokenKind::KwIf => {
                            let kw = self.expect(&TokenKind::KwIf, "`if`")?;
                            self.check_depth(depth + 1, &kw.span)?;
                            frames.push(ParseFrame::Block {
                                lb_span,
                                stmts,
                                tail,
                                depth,
                                state: BlockWait::AfterIf,
                            });
                            frames.push(ParseFrame::If {
                                kw_span: kw.span,
                                depth: depth + 1,
                                state: IfWait::Cond,
                            });
                            frames.push(ParseFrame::Expr {
                                min_bp: 0,
                                allow_struct_lit: false,
                                depth: depth + 2,
                                state: ExprWait::Start,
                            });
                        }
                        _ => {
                            frames.push(ParseFrame::Block {
                                lb_span,
                                stmts,
                                tail,
                                depth,
                                state: BlockWait::AfterExprLhs,
                            });
                            frames.push(ParseFrame::Expr {
                                min_bp: 0,
                                allow_struct_lit: true,
                                depth: depth + 1,
                                state: ExprWait::Start,
                            });
                        }
                    }
                }
                (
                    ParseFrame::If {
                        kw_span,
                        depth,
                        state,
                    },
                    val,
                ) => match state {
                    IfWait::Cond => {
                        let Some(ParsedValue::Expr(cond)) = val else {
                            unreachable!("IfWait::Cond expects Expr");
                        };
                        let lb = self.expect(&TokenKind::LBrace, "`{`")?;
                        self.check_depth(depth + 1, &lb.span)?;
                        frames.push(ParseFrame::If {
                            kw_span,
                            depth,
                            state: IfWait::Then { cond },
                        });
                        frames.push(ParseFrame::Block {
                            lb_span: lb.span,
                            stmts: Vec::new(),
                            tail: None,
                            depth: depth + 1,
                            state: BlockWait::NextStmt,
                        });
                    }
                    IfWait::Then { cond } => {
                        let Some(ParsedValue::Block(then_block)) = val else {
                            unreachable!("IfWait::Then expects Block");
                        };
                        if self.eat(&TokenKind::KwElse) {
                            if matches!(self.peek_kind(), TokenKind::KwIf) {
                                let kw2 = self.expect(&TokenKind::KwIf, "`if`")?;
                                self.check_depth(depth + 1, &kw2.span)?;
                                frames.push(ParseFrame::If {
                                    kw_span,
                                    depth,
                                    state: IfWait::ElseIf { cond, then_block },
                                });
                                frames.push(ParseFrame::If {
                                    kw_span: kw2.span,
                                    depth: depth + 1,
                                    state: IfWait::Cond,
                                });
                                frames.push(ParseFrame::Expr {
                                    min_bp: 0,
                                    allow_struct_lit: false,
                                    depth: depth + 2,
                                    state: ExprWait::Start,
                                });
                            } else {
                                let lb = self.expect(&TokenKind::LBrace, "`{`")?;
                                self.check_depth(depth + 1, &lb.span)?;
                                frames.push(ParseFrame::If {
                                    kw_span,
                                    depth,
                                    state: IfWait::ElseBlock { cond, then_block },
                                });
                                frames.push(ParseFrame::Block {
                                    lb_span: lb.span,
                                    stmts: Vec::new(),
                                    tail: None,
                                    depth: depth + 1,
                                    state: BlockWait::NextStmt,
                                });
                            }
                        } else {
                            let span = kw_span.merge(&then_block.span);
                            pending = Some(ParsedValue::Expr(Box::new(Expr::If {
                                cond,
                                then_block,
                                else_block: None,
                                span,
                            })));
                        }
                    }
                    IfWait::ElseIf { cond, then_block } => {
                        let Some(ParsedValue::Expr(nested)) = val else {
                            unreachable!("IfWait::ElseIf expects Expr");
                        };
                        let nspan = nested.span().clone();
                        let span = kw_span.merge(&nspan);
                        let else_block = Some(Box::new(Block {
                            stmts: Vec::new(),
                            tail: Some(nested),
                            span: nspan,
                        }));
                        pending = Some(ParsedValue::Expr(Box::new(Expr::If {
                            cond,
                            then_block,
                            else_block,
                            span,
                        })));
                    }
                    IfWait::ElseBlock { cond, then_block } => {
                        let Some(ParsedValue::Block(blk)) = val else {
                            unreachable!("IfWait::ElseBlock expects Block");
                        };
                        let span = kw_span.merge(&blk.span);
                        pending = Some(ParsedValue::Expr(Box::new(Expr::If {
                            cond,
                            then_block,
                            else_block: Some(blk),
                            span,
                        })));
                    }
                },
                (
                    ParseFrame::Expr {
                        min_bp,
                        allow_struct_lit,
                        depth,
                        state,
                    },
                    val,
                ) => {
                    let mut check_postfix = true;
                    let mut expr = match state {
                        ExprWait::Start => {
                            let span_here = self.current().span.clone();
                            self.check_depth(depth, &span_here)?;
                            match self.peek_kind() {
                                TokenKind::Minus => {
                                    let tok = self.bump();
                                    frames.push(ParseFrame::Expr {
                                        min_bp,
                                        allow_struct_lit,
                                        depth,
                                        state: ExprWait::Unary {
                                            op: UnaryOp::Neg,
                                            tok_span: tok.span,
                                        },
                                    });
                                    frames.push(ParseFrame::Expr {
                                        min_bp: 13,
                                        allow_struct_lit,
                                        depth: depth + 1,
                                        state: ExprWait::Start,
                                    });
                                    continue;
                                }
                                TokenKind::Bang => {
                                    let tok = self.bump();
                                    frames.push(ParseFrame::Expr {
                                        min_bp,
                                        allow_struct_lit,
                                        depth,
                                        state: ExprWait::Unary {
                                            op: UnaryOp::Not,
                                            tok_span: tok.span,
                                        },
                                    });
                                    frames.push(ParseFrame::Expr {
                                        min_bp: 13,
                                        allow_struct_lit,
                                        depth: depth + 1,
                                        state: ExprWait::Start,
                                    });
                                    continue;
                                }
                                TokenKind::IntLit(_) => {
                                    let tok = self.bump();
                                    let TokenKind::IntLit(v) = tok.kind else {
                                        unreachable!()
                                    };
                                    Box::new(Expr::Int(v, tok.span))
                                }
                                TokenKind::FloatLit(_) => {
                                    let tok = self.bump();
                                    let TokenKind::FloatLit(v) = tok.kind else {
                                        unreachable!()
                                    };
                                    Box::new(Expr::Float(v, tok.span))
                                }
                                TokenKind::KwTrue => {
                                    let tok = self.bump();
                                    Box::new(Expr::Bool(true, tok.span))
                                }
                                TokenKind::KwFalse => {
                                    let tok = self.bump();
                                    Box::new(Expr::Bool(false, tok.span))
                                }
                                TokenKind::StringLit(_) => {
                                    let tok = self.bump();
                                    let TokenKind::StringLit(s) = tok.kind else {
                                        unreachable!()
                                    };
                                    Box::new(Expr::String(s, tok.span))
                                }
                                TokenKind::KwNone => {
                                    let tok = self.bump();
                                    Box::new(Expr::None(tok.span))
                                }
                                TokenKind::KwState => {
                                    let tok = self.bump();
                                    Box::new(Expr::StateRef(tok.span))
                                }
                                TokenKind::KwSome => {
                                    let tok = self.bump();
                                    self.expect(&TokenKind::LParen, "`(` after `Some`")?;
                                    frames.push(ParseFrame::Expr {
                                        min_bp,
                                        allow_struct_lit,
                                        depth,
                                        state: ExprWait::SomeArg { tok_span: tok.span },
                                    });
                                    frames.push(ParseFrame::Expr {
                                        min_bp: 0,
                                        allow_struct_lit: true,
                                        depth: depth + 1,
                                        state: ExprWait::Start,
                                    });
                                    continue;
                                }
                                TokenKind::KwIf => {
                                    let kw = self.expect(&TokenKind::KwIf, "`if`")?;
                                    self.check_depth(depth, &kw.span)?;
                                    frames.push(ParseFrame::Expr {
                                        min_bp,
                                        allow_struct_lit,
                                        depth,
                                        state: ExprWait::PrimaryDone,
                                    });
                                    frames.push(ParseFrame::If {
                                        kw_span: kw.span,
                                        depth,
                                        state: IfWait::Cond,
                                    });
                                    frames.push(ParseFrame::Expr {
                                        min_bp: 0,
                                        allow_struct_lit: false,
                                        depth: depth + 1,
                                        state: ExprWait::Start,
                                    });
                                    continue;
                                }
                                TokenKind::LParen => {
                                    let lp = self.bump();
                                    if self.eat(&TokenKind::RParen) {
                                        let rp = self.tokens[self.pos - 1].span.clone();
                                        Box::new(Expr::Unit(lp.span.merge(&rp)))
                                    } else {
                                        frames.push(ParseFrame::Expr {
                                            min_bp,
                                            allow_struct_lit,
                                            depth,
                                            state: ExprWait::ParenFirst { lp_span: lp.span },
                                        });
                                        frames.push(ParseFrame::Expr {
                                            min_bp: 0,
                                            allow_struct_lit: true,
                                            depth: depth + 1,
                                            state: ExprWait::Start,
                                        });
                                        continue;
                                    }
                                }
                                TokenKind::LBracket => {
                                    let lb = self.bump();
                                    if matches!(
                                        self.peek_kind(),
                                        TokenKind::RBracket | TokenKind::Eof
                                    ) {
                                        let rb = self.expect(&TokenKind::RBracket, "`]`")?;
                                        Box::new(Expr::List(Vec::new(), lb.span.merge(&rb.span)))
                                    } else {
                                        frames.push(ParseFrame::Expr {
                                            min_bp,
                                            allow_struct_lit,
                                            depth,
                                            state: ExprWait::ListItem {
                                                lb_span: lb.span,
                                                items: Vec::new(),
                                            },
                                        });
                                        frames.push(ParseFrame::Expr {
                                            min_bp: 0,
                                            allow_struct_lit: true,
                                            depth: depth + 1,
                                            state: ExprWait::Start,
                                        });
                                        continue;
                                    }
                                }
                                TokenKind::Ident(_) => {
                                    let tok = self.bump();
                                    let TokenKind::Ident(name) = tok.kind else {
                                        unreachable!()
                                    };
                                    if allow_struct_lit && self.looks_like_record_init() {
                                        self.bump(); // '{'
                                        if matches!(
                                            self.peek_kind(),
                                            TokenKind::RBrace | TokenKind::Eof
                                        ) {
                                            let rb = self.expect(&TokenKind::RBrace, "`}`")?;
                                            Box::new(Expr::RecordInit {
                                                name,
                                                fields: Vec::new(),
                                                span: tok.span.merge(&rb.span),
                                            })
                                        } else {
                                            let (fname, fspan) =
                                                self.expect_name_or_kw("field name")?;
                                            self.expect(&TokenKind::Colon, "`:`")?;
                                            frames.push(ParseFrame::Expr {
                                                min_bp,
                                                allow_struct_lit,
                                                depth,
                                                state: ExprWait::RecordField {
                                                    start_span: tok.span,
                                                    name,
                                                    fields: Vec::new(),
                                                    fname,
                                                    fspan,
                                                },
                                            });
                                            frames.push(ParseFrame::Expr {
                                                min_bp: 0,
                                                allow_struct_lit: true,
                                                depth: depth + 1,
                                                state: ExprWait::Start,
                                            });
                                            continue;
                                        }
                                    } else {
                                        Box::new(Expr::Ident(name, tok.span))
                                    }
                                }
                                _ => {
                                    let tok = self.current().clone();
                                    return Err(Box::new(Diagnostic::error(
                                        "E1107",
                                        format!(
                                            "expected expression, found `{}`",
                                            token_label(&tok.kind)
                                        ),
                                        tok.span,
                                    )));
                                }
                            }
                        }
                        ExprWait::Unary { op, tok_span } => {
                            let Some(ParsedValue::Expr(inner)) = val else {
                                unreachable!("Unary expects Expr");
                            };
                            check_postfix = false;
                            let span = tok_span.merge(inner.span());
                            Box::new(Expr::Unary {
                                op,
                                expr: inner,
                                span,
                            })
                        }
                        ExprWait::SomeArg { tok_span } => {
                            let Some(ParsedValue::Expr(inner)) = val else {
                                unreachable!("SomeArg expects Expr");
                            };
                            let rp = self.expect(&TokenKind::RParen, "`)`")?;
                            Box::new(Expr::Some(inner, tok_span.merge(&rp.span)))
                        }
                        ExprWait::PrimaryDone => {
                            let Some(ParsedValue::Expr(inner)) = val else {
                                unreachable!("PrimaryDone expects Expr");
                            };
                            inner
                        }
                        ExprWait::ParenFirst { lp_span } => {
                            let Some(ParsedValue::Expr(first)) = val else {
                                unreachable!("ParenFirst expects Expr");
                            };
                            if self.eat(&TokenKind::Comma) {
                                let items = vec![*first];
                                if matches!(self.peek_kind(), TokenKind::RParen | TokenKind::Eof) {
                                    let rp = self.expect(&TokenKind::RParen, "`)`")?;
                                    Box::new(Expr::Tuple(items, lp_span.merge(&rp.span)))
                                } else {
                                    frames.push(ParseFrame::Expr {
                                        min_bp,
                                        allow_struct_lit,
                                        depth,
                                        state: ExprWait::ParenTuple { lp_span, items },
                                    });
                                    frames.push(ParseFrame::Expr {
                                        min_bp: 0,
                                        allow_struct_lit: true,
                                        depth: depth + 1,
                                        state: ExprWait::Start,
                                    });
                                    continue;
                                }
                            } else {
                                self.expect(&TokenKind::RParen, "`)`")?;
                                first
                            }
                        }
                        ExprWait::ParenTuple { lp_span, mut items } => {
                            let Some(ParsedValue::Expr(item)) = val else {
                                unreachable!("ParenTuple expects Expr");
                            };
                            items.push(*item);
                            if self.eat(&TokenKind::Comma)
                                && !matches!(self.peek_kind(), TokenKind::RParen | TokenKind::Eof)
                            {
                                frames.push(ParseFrame::Expr {
                                    min_bp,
                                    allow_struct_lit,
                                    depth,
                                    state: ExprWait::ParenTuple { lp_span, items },
                                });
                                frames.push(ParseFrame::Expr {
                                    min_bp: 0,
                                    allow_struct_lit: true,
                                    depth: depth + 1,
                                    state: ExprWait::Start,
                                });
                                continue;
                            }
                            let rp = self.expect(&TokenKind::RParen, "`)`")?;
                            Box::new(Expr::Tuple(items, lp_span.merge(&rp.span)))
                        }
                        ExprWait::ListItem { lb_span, mut items } => {
                            let Some(ParsedValue::Expr(item)) = val else {
                                unreachable!("ListItem expects Expr");
                            };
                            items.push(*item);
                            if self.eat(&TokenKind::Comma)
                                && !matches!(self.peek_kind(), TokenKind::RBracket | TokenKind::Eof)
                            {
                                frames.push(ParseFrame::Expr {
                                    min_bp,
                                    allow_struct_lit,
                                    depth,
                                    state: ExprWait::ListItem { lb_span, items },
                                });
                                frames.push(ParseFrame::Expr {
                                    min_bp: 0,
                                    allow_struct_lit: true,
                                    depth: depth + 1,
                                    state: ExprWait::Start,
                                });
                                continue;
                            }
                            let rb = self.expect(&TokenKind::RBracket, "`]`")?;
                            Box::new(Expr::List(items, lb_span.merge(&rb.span)))
                        }
                        ExprWait::RecordField {
                            start_span,
                            name,
                            mut fields,
                            fname,
                            fspan,
                        } => {
                            let Some(ParsedValue::Expr(fval)) = val else {
                                unreachable!("RecordField expects Expr");
                            };
                            let span = fspan.merge(fval.span());
                            fields.push((fname, *fval, span));
                            if self.eat(&TokenKind::Comma)
                                && !matches!(self.peek_kind(), TokenKind::RBrace | TokenKind::Eof)
                            {
                                let (next_fname, next_fspan) =
                                    self.expect_name_or_kw("field name")?;
                                self.expect(&TokenKind::Colon, "`:`")?;
                                frames.push(ParseFrame::Expr {
                                    min_bp,
                                    allow_struct_lit,
                                    depth,
                                    state: ExprWait::RecordField {
                                        start_span,
                                        name,
                                        fields,
                                        fname: next_fname,
                                        fspan: next_fspan,
                                    },
                                });
                                frames.push(ParseFrame::Expr {
                                    min_bp: 0,
                                    allow_struct_lit: true,
                                    depth: depth + 1,
                                    state: ExprWait::Start,
                                });
                                continue;
                            }
                            let rb = self.expect(&TokenKind::RBrace, "`}`")?;
                            Box::new(Expr::RecordInit {
                                name,
                                fields,
                                span: start_span.merge(&rb.span),
                            })
                        }
                        ExprWait::CallArg {
                            mut callee,
                            mut args,
                        } => {
                            let Some(ParsedValue::Expr(arg)) = val else {
                                unreachable!("CallArg expects Expr");
                            };
                            args.push(*arg);
                            if self.eat(&TokenKind::Comma)
                                && !matches!(self.peek_kind(), TokenKind::RParen | TokenKind::Eof)
                            {
                                frames.push(ParseFrame::Expr {
                                    min_bp,
                                    allow_struct_lit,
                                    depth,
                                    state: ExprWait::CallArg { callee, args },
                                });
                                frames.push(ParseFrame::Expr {
                                    min_bp: 0,
                                    allow_struct_lit: true,
                                    depth: depth + 1,
                                    state: ExprWait::Start,
                                });
                                continue;
                            }
                            let rp = self.expect(&TokenKind::RParen, "`)`")?;
                            let span = callee.span().merge(&rp.span);
                            callee = Box::new(Expr::Call { callee, args, span });
                            callee
                        }
                        ExprWait::BinaryRight { left, op } => {
                            let Some(ParsedValue::Expr(right)) = val else {
                                unreachable!("BinaryRight expects Expr");
                            };
                            check_postfix = false;
                            let span = left.span().merge(right.span());
                            Box::new(Expr::Binary {
                                op,
                                left,
                                right,
                                span,
                            })
                        }
                    };

                    let mut cur_depth = depth;
                    if check_postfix {
                        loop {
                            if self.eat(&TokenKind::Dot) {
                                let (field, fspan) =
                                    self.expect_name_or_kw("field or method name after `.`")?;
                                let span = expr.span().merge(&fspan);
                                cur_depth += 1;
                                self.check_depth(cur_depth, &span)?;
                                expr = Box::new(Expr::FieldAccess {
                                    object: expr,
                                    field,
                                    span,
                                });
                            } else if self.eat(&TokenKind::LParen) {
                                if matches!(self.peek_kind(), TokenKind::RParen | TokenKind::Eof) {
                                    let rp = self.expect(&TokenKind::RParen, "`)`")?;
                                    let span = expr.span().merge(&rp.span);
                                    cur_depth += 1;
                                    self.check_depth(cur_depth, &span)?;
                                    expr = Box::new(Expr::Call {
                                        callee: expr,
                                        args: Vec::new(),
                                        span,
                                    });
                                } else {
                                    cur_depth += 1;
                                    self.check_depth(cur_depth, expr.span())?;
                                    frames.push(ParseFrame::Expr {
                                        min_bp,
                                        allow_struct_lit,
                                        depth: cur_depth,
                                        state: ExprWait::CallArg {
                                            callee: expr,
                                            args: Vec::new(),
                                        },
                                    });
                                    frames.push(ParseFrame::Expr {
                                        min_bp: 0,
                                        allow_struct_lit: true,
                                        depth: cur_depth + 1,
                                        state: ExprWait::Start,
                                    });
                                    continue 'driver;
                                }
                            } else {
                                break;
                            }
                        }
                    }

                    if let Some((l_bp, r_bp, op)) = Self::infix_binding_power(self.peek_kind()) {
                        if l_bp >= min_bp {
                            let op_tok = self.bump();
                            let next_depth = cur_depth + 1;
                            self.check_depth(next_depth, &op_tok.span)?;
                            frames.push(ParseFrame::Expr {
                                min_bp,
                                allow_struct_lit,
                                depth: next_depth,
                                state: ExprWait::BinaryRight { left: expr, op },
                            });
                            frames.push(ParseFrame::Expr {
                                min_bp: r_bp,
                                allow_struct_lit,
                                depth: next_depth + 1,
                                state: ExprWait::Start,
                            });
                            continue;
                        }
                    }

                    pending = Some(ParsedValue::Expr(expr));
                }
            }
        }

        pending.ok_or_else(|| {
            Box::new(Diagnostic::error(
                "E1101",
                "unexpected end of expression",
                self.current().span.clone(),
            ))
        })
    }

    fn build_assign_stmt(&mut self, expr: Expr, rhs: Expr) -> ParseResult<Stmt> {
        let span = expr.span().merge(rhs.span());
        let target = match expr {
            Expr::Ident(name, sp) => AssignTarget::Var(name, sp),
            Expr::FieldAccess {
                object,
                field,
                span: fspan,
            } => match *object {
                Expr::StateRef(_) => AssignTarget::Field {
                    object: "state".to_string(),
                    field,
                    span: fspan,
                },
                Expr::Ident(obj, _) => AssignTarget::Field {
                    object: obj,
                    field,
                    span: fspan,
                },
                _ => {
                    return Err(Box::new(Diagnostic::error(
                        "E1106",
                        "invalid assignment target",
                        fspan,
                    )));
                }
            },
            other => {
                return Err(Box::new(Diagnostic::error(
                    "E1106",
                    "left-hand side of assignment must be a variable or `state.field`",
                    other.span().clone(),
                )));
            }
        };
        self.eat(&TokenKind::Semicolon);
        Ok(Stmt::Assign {
            target,
            value: rhs,
            span,
        })
    }

    fn infix_binding_power(kind: &TokenKind) -> Option<(u8, u8, BinaryOp)> {
        match kind {
            TokenKind::OrOr => Some((1, 2, BinaryOp::Or)),
            TokenKind::AndAnd => Some((3, 4, BinaryOp::And)),
            TokenKind::EqEq => Some((5, 6, BinaryOp::Eq)),
            TokenKind::NotEq => Some((5, 6, BinaryOp::Ne)),
            TokenKind::Lt => Some((7, 8, BinaryOp::Lt)),
            TokenKind::Le => Some((7, 8, BinaryOp::Le)),
            TokenKind::Gt => Some((7, 8, BinaryOp::Gt)),
            TokenKind::Ge => Some((7, 8, BinaryOp::Ge)),
            TokenKind::Plus => Some((9, 10, BinaryOp::Add)),
            TokenKind::Minus => Some((9, 10, BinaryOp::Sub)),
            TokenKind::Star => Some((11, 12, BinaryOp::Mul)),
            TokenKind::Slash => Some((11, 12, BinaryOp::Div)),
            TokenKind::Percent => Some((11, 12, BinaryOp::Mod)),
            _ => None,
        }
    }

    fn looks_like_record_init(&self) -> bool {
        if !matches!(self.peek_kind(), TokenKind::LBrace) {
            return false;
        }
        matches!(
            (
                self.tokens.get(self.pos + 1).map(|t| &t.kind),
                self.tokens.get(self.pos + 2).map(|t| &t.kind)
            ),
            (Some(TokenKind::RBrace), _)
                | (Some(TokenKind::Ident(_)), Some(TokenKind::Colon))
                | (Some(TokenKind::KwState), Some(TokenKind::Colon))
        )
    }
}

fn token_label(kind: &TokenKind) -> String {
    match kind {
        TokenKind::KwModule => "module".into(),
        TokenKind::KwUse => "use".into(),
        TokenKind::KwCapability => "capability".into(),
        TokenKind::KwRecord => "record".into(),
        TokenKind::KwFn => "fn".into(),
        TokenKind::KwLet => "let".into(),
        TokenKind::KwIf => "if".into(),
        TokenKind::KwElse => "else".into(),
        TokenKind::KwStream => "stream".into(),
        TokenKind::KwOn => "on".into(),
        TokenKind::KwEmit => "emit".into(),
        TokenKind::KwWidget => "widget".into(),
        TokenKind::KwState => "state".into(),
        TokenKind::KwView => "view".into(),
        TokenKind::KwReturn => "return".into(),
        TokenKind::KwTrue => "true".into(),
        TokenKind::KwFalse => "false".into(),
        TokenKind::KwSome => "Some".into(),
        TokenKind::KwNone => "None".into(),
        TokenKind::Ident(s) => s.clone(),
        TokenKind::IntLit(n) => n.to_string(),
        TokenKind::FloatLit(f) => f.to_string(),
        TokenKind::StringLit(s) => format!("\"{s}\""),
        TokenKind::Arrow => "->".into(),
        TokenKind::EqEq => "==".into(),
        TokenKind::NotEq => "!=".into(),
        TokenKind::Le => "<=".into(),
        TokenKind::Ge => ">=".into(),
        TokenKind::AndAnd => "&&".into(),
        TokenKind::OrOr => "||".into(),
        TokenKind::Plus => "+".into(),
        TokenKind::Minus => "-".into(),
        TokenKind::Star => "*".into(),
        TokenKind::Slash => "/".into(),
        TokenKind::Percent => "%".into(),
        TokenKind::Bang => "!".into(),
        TokenKind::Eq => "=".into(),
        TokenKind::Colon => ":".into(),
        TokenKind::Comma => ",".into(),
        TokenKind::Dot => ".".into(),
        TokenKind::Semicolon => ";".into(),
        TokenKind::LParen => "(".into(),
        TokenKind::RParen => ")".into(),
        TokenKind::LBrace => "{".into(),
        TokenKind::RBrace => "}".into(),
        TokenKind::LBracket => "[".into(),
        TokenKind::RBracket => "]".into(),
        TokenKind::Lt => "<".into(),
        TokenKind::Gt => ">".into(),
        TokenKind::Eof => "<eof>".into(),
    }
}

enum ParsedValue {
    Expr(Box<Expr>),
    Block(Box<Block>),
}

enum ParseFrame {
    Block {
        lb_span: Span,
        stmts: Vec<Stmt>,
        tail: Option<Box<Expr>>,
        depth: usize,
        state: BlockWait,
    },
    If {
        kw_span: Span,
        depth: usize,
        state: IfWait,
    },
    Expr {
        min_bp: u8,
        allow_struct_lit: bool,
        depth: usize,
        state: ExprWait,
    },
}

enum BlockWait {
    NextStmt,
    AfterLet {
        kw_span: Span,
        name: String,
        ty: Option<TypeExpr>,
    },
    AfterReturn {
        kw_span: Span,
    },
    AfterEmit {
        kw_span: Span,
        topic: DottedIdent,
    },
    AfterIf,
    AfterExprLhs,
    AfterAssignRhs {
        lhs: Box<Expr>,
    },
}

enum IfWait {
    Cond,
    Then {
        cond: Box<Expr>,
    },
    ElseIf {
        cond: Box<Expr>,
        then_block: Box<Block>,
    },
    ElseBlock {
        cond: Box<Expr>,
        then_block: Box<Block>,
    },
}

enum ExprWait {
    Start,
    Unary {
        op: UnaryOp,
        tok_span: Span,
    },
    SomeArg {
        tok_span: Span,
    },
    PrimaryDone,
    ParenFirst {
        lp_span: Span,
    },
    ParenTuple {
        lp_span: Span,
        items: Vec<Expr>,
    },
    ListItem {
        lb_span: Span,
        items: Vec<Expr>,
    },
    RecordField {
        start_span: Span,
        name: String,
        fields: Vec<(String, Expr, Span)>,
        fname: String,
        fspan: Span,
    },
    CallArg {
        callee: Box<Expr>,
        args: Vec<Expr>,
    },
    BinaryRight {
        left: Box<Expr>,
        op: BinaryOp,
    },
}
