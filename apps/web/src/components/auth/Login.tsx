"use client";
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import {
  Card,
  Col,
  Container,
  Input,
  Label,
  Row,
  Button,
  Form,
  Alert,
  Spinner,
} from "reactstrap";
import AuthSlider from "@/components/auth/AuthSlider";

const Login = () => {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordShow, setPasswordShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const res = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);
    if (res?.error) {
      setError("Geçersiz e-posta veya şifre.");
      return;
    }
    router.push("/dashboard");
  };

  return (
    <div className="auth-page-wrapper auth-bg-cover py-5 d-flex justify-content-center align-items-center min-vh-100">
      <div className="bg-overlay"></div>
      <div className="auth-page-content overflow-hidden pt-lg-5">
        <Container>
          <Row>
            <Col lg={12}>
              <Card className="overflow-hidden card-bg-fill galaxy-border-none">
                <Row className="g-0">
                  <AuthSlider />
                  <Col lg={6}>
                    <div className="p-lg-5 p-4">
                      <div>
                        <h5 className="text-primary">Tekrar hoş geldiniz!</h5>
                        <p className="text-muted">Velocity&apos;ye giriş yapın.</p>
                      </div>
                      <div className="mt-4">
                        {error && <Alert color="danger">{error}</Alert>}
                        <Form onSubmit={handleSubmit}>
                          <div className="mb-3">
                            <Label htmlFor="email" className="form-label">
                              E-posta
                            </Label>
                            <Input
                              type="email"
                              className="form-control"
                              id="email"
                              placeholder="E-posta girin"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              required
                            />
                          </div>
                          <div className="mb-3">
                            <div className="float-end">
                              <Link href="/forgot-password" className="text-muted">
                                Şifremi unuttum?
                              </Link>
                            </div>
                            <Label className="form-label" htmlFor="password-input">
                              Şifre
                            </Label>
                            <div className="position-relative auth-pass-inputgroup mb-3">
                              <Input
                                type={passwordShow ? "text" : "password"}
                                className="form-control pe-5 password-input"
                                placeholder="Şifre girin"
                                id="password-input"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                required
                              />
                              <Button
                                color="link"
                                onClick={() => setPasswordShow(!passwordShow)}
                                className="position-absolute end-0 top-0 text-decoration-none text-muted password-addon"
                                type="button"
                              >
                                <i className="ri-eye-fill align-middle"></i>
                              </Button>
                            </div>
                          </div>
                          <div className="mt-4">
                            <Button
                              color="success"
                              className="w-100"
                              type="submit"
                              disabled={loading}
                            >
                              {loading ? (
                                <Spinner size="sm" className="me-2" />
                              ) : null}
                              Giriş yap
                            </Button>
                          </div>
                        </Form>
                      </div>
                      <div className="mt-5 text-center">
                        <p className="mb-0">
                          Hesabın yok mu?{" "}
                          <Link
                            href="/register"
                            className="fw-semibold text-primary text-decoration-underline"
                          >
                            Kayıt ol
                          </Link>
                        </p>
                      </div>
                    </div>
                  </Col>
                </Row>
              </Card>
            </Col>
          </Row>
        </Container>
      </div>
    </div>
  );
};

export default Login;
