"use client";
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Card, Col, Container, Input, Label, Row, Button, Form, Alert, Spinner } from "reactstrap";
import AuthSlider from "@/components/auth/AuthSlider";
import { registerAction } from "@/app/(auth)/register/actions";

const Register = () => {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const fd = new FormData(e.currentTarget);
    const res = await registerAction(fd);
    if (!res.ok) {
      setLoading(false);
      setError(res.error ?? "Hata");
      return;
    }
    const signRes = await signIn("credentials", {
      email: String(fd.get("email")),
      password: String(fd.get("password")),
      redirect: false,
    });
    setLoading(false);
    if (signRes?.error) {
      router.push("/login");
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
                      <h5 className="text-primary">Hesap oluştur</h5>
                      <p className="text-muted">Velocity&apos;ye ücretsiz kaydolun.</p>
                      <div className="mt-4">
                        {error && <Alert color="danger">{error}</Alert>}
                        <Form onSubmit={onSubmit}>
                          <div className="mb-3">
                            <Label htmlFor="fullName" className="form-label">Ad Soyad</Label>
                            <Input id="fullName" name="fullName" type="text" required />
                          </div>
                          <div className="mb-3">
                            <Label htmlFor="email" className="form-label">E-posta</Label>
                            <Input id="email" name="email" type="email" required />
                          </div>
                          <div className="mb-3">
                            <Label htmlFor="phone" className="form-label">Telefon</Label>
                            <Input id="phone" name="phone" type="tel" />
                          </div>
                          <div className="mb-3">
                            <Label htmlFor="password" className="form-label">Şifre</Label>
                            <Input id="password" name="password" type="password" required />
                          </div>
                          <div className="mb-3">
                            <Label htmlFor="passwordConfirm" className="form-label">Şifre Tekrar</Label>
                            <Input id="passwordConfirm" name="passwordConfirm" type="password" required />
                          </div>
                          <div className="form-check mb-2">
                            <Input className="form-check-input" type="checkbox" id="kvkk" name="kvkk" />
                            <Label className="form-check-label" htmlFor="kvkk">
                              <Link href="/kvkk" target="_blank">KVKK Aydınlatma Metni</Link>&apos;ni okudum, onaylıyorum.
                            </Label>
                          </div>
                          <div className="form-check mb-2">
                            <Input className="form-check-input" type="checkbox" id="membershipAgreement" name="membershipAgreement" />
                            <Label className="form-check-label" htmlFor="membershipAgreement">
                              <Link href="/uyelik-sozlesmesi" target="_blank">Üyelik Sözleşmesi</Link>&apos;ni kabul ediyorum.
                            </Label>
                          </div>
                          <div className="form-check mb-3">
                            <Input className="form-check-input" type="checkbox" id="commercialMessage" name="commercialMessage" />
                            <Label className="form-check-label" htmlFor="commercialMessage">
                              <Link href="/ticari-ileti" target="_blank">Ticari İleti</Link> almak istiyorum (opsiyonel).
                            </Label>
                          </div>
                          <Button color="success" className="w-100" type="submit" disabled={loading}>
                            {loading ? <Spinner size="sm" className="me-2" /> : null}
                            Kayıt ol
                          </Button>
                        </Form>
                      </div>
                      <div className="mt-4 text-center">
                        <p className="mb-0">
                          Zaten hesabın var mı?{" "}
                          <Link href="/login" className="fw-semibold text-primary text-decoration-underline">Giriş yap</Link>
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

export default Register;
